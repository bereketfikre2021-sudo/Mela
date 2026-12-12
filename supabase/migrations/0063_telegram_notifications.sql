-- MELA 0063: Telegram notification hooks via pg_net + database triggers.
--
-- Architecture:
--   Database triggers → notify_telegram() → pg_net.http_post() → Edge Function
--   → Telegram Bot API → Your admin chat
--
-- Events:
--   1. new_signup        — auth.users INSERT  (via auth hook)
--   2. new_business      — businesses INSERT  (non-personal only)
--   3. payment_submitted — payment_submissions INSERT
--   4. payment_approved  — payment_submissions UPDATE status→approved
--   5. payment_rejected  — payment_submissions UPDATE status→rejected
--   6. subscription_expired — account_subscriptions UPDATE status→expired
--
-- Prerequisites:
--   • pg_net extension enabled  (Supabase: Database → Extensions → pg_net)
--   • Edge Function deployed:   supabase/functions/telegram-notify/index.ts
--   • App secrets set in Supabase Dashboard → Edge Functions → Secrets:
--       TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, WEBHOOK_SECRET
--
-- The WEBHOOK_SECRET and function URL are stored in site_settings so they
-- can be managed via the admin panel without a code redeploy.

-- ── 0. Enable pg_net if not already enabled ───────────────────────────────────
-- (safe to run even if already enabled)
create extension if not exists pg_net schema extensions;

-- ── 1. Store Telegram config in site_settings ─────────────────────────────────
-- Values are populated via the admin panel (SiteSettingsPage).
-- Seed placeholder rows so the keys exist.

insert into public.site_settings (key, value) values
  ('telegram_webhook_url',    ''),  -- e.g. https://<project>.supabase.co/functions/v1/telegram-notify
  ('telegram_webhook_secret', ''),  -- matches WEBHOOK_SECRET env var in edge function
  ('telegram_notify_signup',      'true'),
  ('telegram_notify_business',    'true'),
  ('telegram_notify_payment',     'true'),
  ('telegram_notify_expired',     'true')
on conflict (key) do nothing;

-- ── 2. Core dispatch function ─────────────────────────────────────────────────
-- Called by every trigger. Reads url + secret from site_settings and fires
-- a non-blocking HTTP POST via pg_net. Silently skips if not configured.

create or replace function public.notify_telegram(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url    text;
  v_secret text;
begin
  -- Read config from site_settings
  select value into v_url    from public.site_settings where key = 'telegram_webhook_url'    limit 1;
  select value into v_secret from public.site_settings where key = 'telegram_webhook_secret' limit 1;

  -- Skip silently if not configured
  if v_url is null or trim(v_url) = '' then
    return;
  end if;

  -- Non-blocking async HTTP POST via pg_net
  perform extensions.http_post(
    url         := v_url,
    body        := p_payload::text,
    headers     := jsonb_build_object(
                     'Content-Type',      'application/json',
                     'x-webhook-secret',  coalesce(v_secret, '')
                   )
  );

exception when others then
  -- Never let a notification failure break the main transaction
  null;
end;
$$;

-- No public grant — only called internally by SECURITY DEFINER trigger functions

-- ── 3. Trigger: new non-personal business ─────────────────────────────────────

create or replace function public.trg_notify_new_business()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled text;
  v_email   text;
begin
  -- Only fire for non-personal business workspaces
  if NEW.type = 'personal' then return NEW; end if;

  select value into v_enabled from public.site_settings where key = 'telegram_notify_business' limit 1;
  if coalesce(v_enabled, 'true') <> 'true' then return NEW; end if;

  -- Look up owner email from admin_users (has email column)
  select email into v_email from public.admin_users where user_id = NEW.owner_id limit 1;
  -- Fallback: auth.users (available inside SECURITY DEFINER)
  if v_email is null then
    select email into v_email from auth.users where id = NEW.owner_id limit 1;
  end if;

  perform public.notify_telegram(jsonb_build_object(
    'event',            'new_business',
    'owner_email',      coalesce(v_email, 'unknown'),
    'business_name',    NEW.name,
    'business_type',    NEW.type,
    'business_subtype', NEW.subtype,
    'owner_name',       NEW.owner_name,
    'phone',            NEW.phone
  ));

  return NEW;
end;
$$;

drop trigger if exists trg_notify_new_business on public.businesses;
create trigger trg_notify_new_business
  after insert on public.businesses
  for each row execute function public.trg_notify_new_business();

-- ── 4. Trigger: payment_submissions (insert = submitted, update = approved/rejected)

create or replace function public.trg_notify_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled text;
  v_email   text;
  v_name    text;
begin
  select value into v_enabled from public.site_settings where key = 'telegram_notify_payment' limit 1;
  if coalesce(v_enabled, 'true') <> 'true' then
    if TG_OP = 'INSERT' then return NEW; else return NEW; end if;
  end if;

  -- Resolve owner email + name
  select email into v_email from auth.users where id = NEW.owner_id limit 1;
  select owner_name into v_name
    from public.businesses
    where owner_id = NEW.owner_id and type <> 'personal'
    order by created_at asc limit 1;

  if TG_OP = 'INSERT' then
    -- New payment submission
    perform public.notify_telegram(jsonb_build_object(
      'event',          'payment_submitted',
      'owner_email',    coalesce(v_email, 'unknown'),
      'owner_name',     coalesce(v_name, 'Unknown'),
      'plan',           NEW.plan,
      'account_plan',   NEW.account_plan,
      'billing_cycle',  NEW.billing_cycle,
      'amount_etb',     NEW.amount_etb,
      'payment_method', NEW.payment_method,
      'submission_id',  NEW.id
    ));

  elsif TG_OP = 'UPDATE' then
    -- Status change: only fire when status actually changed
    if OLD.status = NEW.status then return NEW; end if;

    if NEW.status = 'approved' then
      perform public.notify_telegram(jsonb_build_object(
        'event',          'payment_approved',
        'owner_email',    coalesce(v_email, 'unknown'),
        'owner_name',     coalesce(v_name, 'Unknown'),
        'plan',           NEW.plan,
        'account_plan',   NEW.account_plan,
        'billing_cycle',  NEW.billing_cycle,
        'amount_etb',     NEW.amount_etb,
        'submission_id',  NEW.id
      ));

    elsif NEW.status = 'rejected' then
      perform public.notify_telegram(jsonb_build_object(
        'event',           'payment_rejected',
        'owner_email',     coalesce(v_email, 'unknown'),
        'owner_name',      coalesce(v_name, 'Unknown'),
        'plan',            NEW.plan,
        'amount_etb',      NEW.amount_etb,
        'reviewer_notes',  NEW.reviewer_notes,
        'submission_id',   NEW.id
      ));
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_notify_payment on public.payment_submissions;
create trigger trg_notify_payment
  after insert or update on public.payment_submissions
  for each row execute function public.trg_notify_payment();

-- ── 5. Trigger: account subscription expires ──────────────────────────────────

create or replace function public.trg_notify_subscription_expired()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled text;
  v_email   text;
  v_name    text;
begin
  -- Only fire when status transitions TO expired
  if NEW.status <> 'expired' then return NEW; end if;
  if OLD.status = 'expired'  then return NEW; end if;

  select value into v_enabled from public.site_settings where key = 'telegram_notify_expired' limit 1;
  if coalesce(v_enabled, 'true') <> 'true' then return NEW; end if;

  select email into v_email from auth.users where id = NEW.owner_id limit 1;
  select owner_name into v_name
    from public.businesses
    where owner_id = NEW.owner_id and type <> 'personal'
    order by created_at asc limit 1;

  perform public.notify_telegram(jsonb_build_object(
    'event',       'subscription_expired',
    'owner_email', coalesce(v_email, 'unknown'),
    'owner_name',  coalesce(v_name, 'Unknown'),
    'plan',        NEW.plan,
    'expired_at',  to_char(now() at time zone 'Africa/Addis_Ababa', 'YYYY-Mon-DD HH24:MI')
  ));

  return NEW;
end;
$$;

drop trigger if exists trg_notify_subscription_expired on public.account_subscriptions;
create trigger trg_notify_subscription_expired
  after update on public.account_subscriptions
  for each row execute function public.trg_notify_subscription_expired();

-- ── 6. Manual send RPC — lets the admin panel send a test ping ────────────────

create or replace function public.admin_send_telegram_test()
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Permission denied.';
  end if;

  perform public.notify_telegram(jsonb_build_object(
    'event',   'new_signup',
    'user_id', '00000000-test-0000-0000-000000000000',
    'email',   'test@mela-ping.internal',
    'joined_at', now()
  ));

  return 'Test notification sent.';
end;
$$;

grant execute on function public.admin_send_telegram_test() to authenticated;

-- ── 7. New-signup trigger via auth.users ──────────────────────────────────────
-- Note: auth.users triggers require superuser in self-hosted Postgres.
-- In Supabase Cloud the recommended approach is Auth Hooks (webhooks).
-- We provide a lightweight helper function that gets called from the
-- ensure_personal_workspace() RPC which fires on every new user's first login,
-- and from a direct auth webhook configured in the Supabase dashboard.

create or replace function public.notify_new_signup(
  p_user_id  uuid,
  p_email    text,
  p_joined_at text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled text;
begin
  select value into v_enabled from public.site_settings where key = 'telegram_notify_signup' limit 1;
  if coalesce(v_enabled, 'true') <> 'true' then return; end if;

  perform public.notify_telegram(jsonb_build_object(
    'event',     'new_signup',
    'user_id',   p_user_id,
    'email',     p_email,
    'joined_at', coalesce(p_joined_at, to_char(now() at time zone 'Africa/Addis_Ababa', 'YYYY-Mon-DD HH24:MI'))
  ));
end;
$$;

-- Called by ensure_personal_workspace on first login if the user has no businesses yet
-- (meaning they just signed up). No public grant needed — called internally.
