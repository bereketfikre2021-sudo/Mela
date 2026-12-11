-- MELA 0057: Business-to-Personal fund transfers.
--
-- A fund transfer is an owner explicitly moving money from a business wallet
-- to their personal wallet. It is NOT automatic — business revenue never
-- silently becomes personal income.
--
-- Both sides are recorded atomically in a single DB transaction:
--   Business side : owner_withdrawal expense record
--   Personal side : business_income_received income record
-- Both records share a fund_transfer_id for linkage and audit.
--
-- LIMITATION NOTICE: This implementation does not validate available balance
-- against business cash on hand because MELA does not currently maintain a
-- real-time cash/bank balance for businesses (sales are recorded as revenue,
-- not as individual account balance movements). The transfer is recorded
-- faithfully; balance validation at the UI layer should warn but not block
-- when reliable balance data is unavailable.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. fund_transfers table
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.fund_transfers (
  id                       uuid        primary key default gen_random_uuid(),
  owner_id                 uuid        not null references auth.users(id) on delete cascade,
  business_id              uuid        not null references public.businesses(id) on delete restrict,
  personal_workspace_id    uuid        not null references public.businesses(id) on delete restrict,
  amount                   numeric(12,2) not null check (amount > 0),
  currency                 text        not null default 'ETB'
                             check (currency in ('ETB')),
  source_account           text,       -- optional: e.g. 'Cash', 'Telebirr', 'Bank'
  destination_account      text,       -- optional: personal account name
  transfer_date            date        not null default current_date,
  note                     text,
  status                   text        not null default 'completed'
                             check (status in ('completed', 'reversed')),
  -- Links to the two transaction records created atomically
  business_expense_id      uuid,       -- references expenses(id) — the owner withdrawal
  personal_income_id       uuid,       -- references income_entries(id) — the business income
  idempotency_key          uuid        not null default gen_random_uuid(),
  reversal_of              uuid        references public.fund_transfers(id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- Idempotency: prevent duplicate transfer submissions
create unique index if not exists fund_transfers_idempotency_key_idx
  on public.fund_transfers (idempotency_key);

create index if not exists fund_transfers_owner_date_idx
  on public.fund_transfers (owner_id, transfer_date desc);

create index if not exists fund_transfers_business_idx
  on public.fund_transfers (business_id);

create index if not exists fund_transfers_personal_workspace_idx
  on public.fund_transfers (personal_workspace_id);

drop trigger if exists fund_transfers_set_updated_at on public.fund_transfers;
create trigger fund_transfers_set_updated_at
  before update on public.fund_transfers
  for each row execute function public.set_updated_at();

alter table public.fund_transfers enable row level security;

create policy "owners select own fund transfers"
  on public.fund_transfers for select
  using (owner_id = auth.uid());

-- No direct INSERT/UPDATE/DELETE — all via RPCs below.

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Add transfer metadata columns to expenses and income_entries.
--    These are nullable — only set when the record is part of a transfer.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.expenses
  add column if not exists fund_transfer_id uuid
    references public.fund_transfers(id) on delete set null,
  add column if not exists is_owner_withdrawal boolean not null default false;

alter table public.income_entries
  add column if not exists fund_transfer_id    uuid
    references public.fund_transfers(id) on delete set null,
  add column if not exists source_business_id  uuid
    references public.businesses(id) on delete set null,
  add column if not exists source_business_name text,  -- snapshot at transfer time
  add column if not exists is_business_transfer boolean not null default false;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Add source constraint to income_entries: allow 'business_transfer' source
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.income_entries
  drop constraint if exists income_entries_source_check;

alter table public.income_entries
  add constraint income_entries_source_check
    check (source in (
      'salary', 'freelance', 'business', 'rental', 'gift', 'investment',
      'business_transfer', 'other'
    ));

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Add owner_withdrawal to expenses categories
-- ─────────────────────────────────────────────────────────────────────────────

-- Check the existing expenses category constraint and extend it safely
do $$
begin
  -- Drop and recreate the category check with owner_withdrawal added
  -- We use DO block so the migration is idempotent
  alter table public.expenses
    drop constraint if exists expenses_category_check;
exception when others then null;
end;
$$;

-- Recreate with all existing categories + owner_withdrawal.
-- 'taxes_fees' is part of the live frontend category list (expenses/types.ts)
-- and MUST be included or existing rows with that category fail the ADD.
-- If the ADD fails with a check violation, find offending values with:
--   select distinct category, count(*) from public.expenses
--   where category not in (<list below>) group by category;
alter table public.expenses
  add constraint expenses_category_check
    check (category in (
      'rent', 'utilities', 'salaries', 'supplies', 'transport',
      'packaging', 'maintenance', 'marketing', 'bank_charges',
      'taxes_fees', 'equipment', 'food_ingredients', 'other',
      'owner_withdrawal'
    ));

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. execute_fund_transfer() RPC — atomically records both sides.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.execute_fund_transfer(
  p_business_id         uuid,
  p_amount              numeric(12,2),
  p_transfer_date       date          default current_date,
  p_note                text          default null,
  p_source_account      text          default null,
  p_destination_account text          default null,
  p_idempotency_key     uuid          default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id              uuid := auth.uid();
  v_personal_workspace_id uuid;
  v_business_name         text;
  v_transfer_id           uuid;
  v_expense_id            uuid;
  v_income_id             uuid;
  v_existing              record;
begin
  if v_owner_id is null then
    raise exception 'Unauthorized';
  end if;

  if p_amount <= 0 then
    raise exception 'Transfer amount must be greater than zero';
  end if;

  -- Verify business ownership
  select name into v_business_name
  from public.businesses
  where id = p_business_id and owner_id = v_owner_id and type <> 'personal';

  if not found then
    raise exception 'Business not found or not owned by caller';
  end if;

  -- Resolve personal workspace
  select personal_workspace_id into v_personal_workspace_id
  from public.user_profiles
  where user_id = v_owner_id;

  if v_personal_workspace_id is null then
    raise exception 'No personal workspace found for this account';
  end if;

  -- Idempotency check
  select id, business_expense_id, personal_income_id
    into v_existing
  from public.fund_transfers
  where idempotency_key = p_idempotency_key
    and owner_id = v_owner_id;

  if found then
    return jsonb_build_object(
      'transfer_id',       v_existing.id,
      'business_expense_id', v_existing.business_expense_id,
      'personal_income_id',  v_existing.personal_income_id,
      'already_exists',    true
    );
  end if;

  -- ── Insert fund_transfers row (placeholder; filled with IDs after) ──────
  insert into public.fund_transfers (
    owner_id, business_id, personal_workspace_id,
    amount, currency, source_account, destination_account,
    transfer_date, note, status, idempotency_key
  )
  values (
    v_owner_id, p_business_id, v_personal_workspace_id,
    p_amount, 'ETB', p_source_account, p_destination_account,
    p_transfer_date, p_note, 'completed', p_idempotency_key
  )
  returning id into v_transfer_id;

  -- ── Business side: record owner withdrawal as an expense ─────────────────
  -- This does NOT reduce profit — it is categorised as owner_withdrawal which
  -- is excluded from profit calculations in reports.
  insert into public.expenses (
    owner_id, business_id, title, category, amount, expense_date,
    description, fund_transfer_id, is_owner_withdrawal
  )
  values (
    v_owner_id, p_business_id,
    'Owner Withdrawal' || case when p_note is not null then ' — ' || p_note else '' end,
    'owner_withdrawal',
    p_amount,
    p_transfer_date,
    'Transfer to personal wallet. Ref: ' || v_transfer_id::text,
    v_transfer_id,
    true
  )
  returning id into v_expense_id;

  -- ── Personal side: record as business income received ────────────────────
  insert into public.income_entries (
    owner_id, business_id, source, amount, note, received_at,
    fund_transfer_id, source_business_id, source_business_name, is_business_transfer
  )
  values (
    v_owner_id, v_personal_workspace_id,
    'business_transfer',
    p_amount,
    'From ' || v_business_name || case when p_note is not null then ': ' || p_note else '' end,
    (p_transfer_date::timestamptz + interval '0'),
    v_transfer_id,
    p_business_id,
    v_business_name,
    true
  )
  returning id into v_income_id;

  -- ── Link back the transaction IDs ─────────────────────────────────────────
  update public.fund_transfers
  set business_expense_id   = v_expense_id,
      personal_income_id    = v_income_id
  where id = v_transfer_id;

  return jsonb_build_object(
    'transfer_id',         v_transfer_id,
    'business_expense_id', v_expense_id,
    'personal_income_id',  v_income_id,
    'already_exists',      false
  );
end;
$$;

revoke execute on function public.execute_fund_transfer(uuid, numeric, date, text, text, text, uuid) from public;
grant  execute on function public.execute_fund_transfer(uuid, numeric, date, text, text, text, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. reverse_fund_transfer() RPC — reverses both sides while preserving history.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.reverse_fund_transfer(
  p_transfer_id     uuid,
  p_reversal_note   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id      uuid := auth.uid();
  v_transfer      record;
  v_reversal_id   uuid;
  v_expense_id    uuid;
  v_income_id     uuid;
begin
  if v_owner_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Load original transfer
  select * into v_transfer
  from public.fund_transfers
  where id = p_transfer_id and owner_id = v_owner_id;

  if not found then
    raise exception 'Transfer not found or not owned by caller';
  end if;

  if v_transfer.status = 'reversed' then
    raise exception 'Transfer % has already been reversed', p_transfer_id;
  end if;

  -- Mark original as reversed (preserve the record)
  update public.fund_transfers
  set status = 'reversed'
  where id = p_transfer_id;

  -- Insert reversal transfer row
  insert into public.fund_transfers (
    owner_id, business_id, personal_workspace_id,
    amount, currency, transfer_date, note, status, reversal_of
  )
  values (
    v_owner_id, v_transfer.business_id, v_transfer.personal_workspace_id,
    v_transfer.amount, v_transfer.currency,
    current_date,
    'Reversal of transfer ' || p_transfer_id::text ||
      case when p_reversal_note is not null then ': ' || p_reversal_note else '' end,
    'reversed',
    p_transfer_id
  )
  returning id into v_reversal_id;

  -- Business side: credit back via a negative expense (or we insert a corrective expense)
  -- We insert a new income entry on the business side to cancel the withdrawal.
  -- Using source='other' for business — the original withdrawal expense is kept
  -- for audit but we reverse its effect with an income entry.
  insert into public.income_entries (
    owner_id, business_id, source, amount, note, received_at, fund_transfer_id
  )
  values (
    v_owner_id, v_transfer.business_id,
    'other',
    v_transfer.amount,
    'Reversal of owner withdrawal (Transfer ' || p_transfer_id::text || ')',
    now(),
    v_reversal_id
  )
  returning id into v_income_id;

  -- Personal side: reverse the income by inserting a corrective expense
  insert into public.expenses (
    owner_id, business_id, title, category, amount, expense_date,
    description, fund_transfer_id
  )
  values (
    v_owner_id, v_transfer.personal_workspace_id,
    'Reversal — Business transfer returned',
    'other',
    v_transfer.amount,
    current_date,
    'Reversal of business transfer ' || p_transfer_id::text,
    v_reversal_id
  )
  returning id into v_expense_id;

  -- Link back
  update public.fund_transfers
  set business_expense_id = v_income_id,
      personal_income_id  = v_expense_id
  where id = v_reversal_id;

  return jsonb_build_object(
    'reversal_id',   v_reversal_id,
    'original_id',   p_transfer_id,
    'status',        'reversed'
  );
end;
$$;

grant execute on function public.reverse_fund_transfer(uuid, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. get_fund_transfers() RPC — paginated transfer history for an owner.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.get_fund_transfers(
  p_business_id uuid default null,
  p_limit       int  default 50,
  p_offset      int  default 0
)
returns table (
  id                     uuid,
  business_id            uuid,
  business_name          text,
  personal_workspace_id  uuid,
  amount                 numeric,
  currency               text,
  source_account         text,
  destination_account    text,
  transfer_date          date,
  note                   text,
  status                 text,
  reversal_of            uuid,
  created_at             timestamptz
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_owner_id uuid := auth.uid();
begin
  if v_owner_id is null then
    raise exception 'Unauthorized';
  end if;

  return query
  select
    ft.id,
    ft.business_id,
    b.name as business_name,
    ft.personal_workspace_id,
    ft.amount,
    ft.currency,
    ft.source_account,
    ft.destination_account,
    ft.transfer_date,
    ft.note,
    ft.status,
    ft.reversal_of,
    ft.created_at
  from public.fund_transfers ft
  join public.businesses b on b.id = ft.business_id
  where ft.owner_id = v_owner_id
    and (p_business_id is null or ft.business_id = p_business_id)
  order by ft.transfer_date desc, ft.created_at desc
  limit p_limit
  offset p_offset;
end;
$$;

grant execute on function public.get_fund_transfers(uuid, int, int) to authenticated;
