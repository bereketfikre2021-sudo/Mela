-- ═══════════════════════════════════════════════════════════════════════════
-- MELA — apply all un-deployed migrations to the live Supabase database
--
-- Run this entire script in the Supabase SQL Editor (one paste, one click).
-- Every statement uses IF NOT EXISTS / OR REPLACE so it is fully idempotent —
-- safe to run more than once.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. expenses: receipt_url column ─────────────────────────────────────────
-- Added for Feature #3 (expense receipt photo). No migration file was written.

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS receipt_url text NULL;

-- Make payment_submissions.business_id nullable — account-level payments
-- have no single business_id (they cover the whole owner account).
ALTER TABLE public.payment_submissions
  ALTER COLUMN business_id DROP NOT NULL;

COMMENT ON COLUMN public.expenses.receipt_url IS
  'Supabase Storage public URL of an attached receipt photo.';


-- ── 2. expenses: recurrence + next_due_date columns (migration 0063) ────────

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS recurrence text NOT NULL DEFAULT 'none'
    CHECK (recurrence IN ('none','daily','weekly','monthly','yearly')),
  ADD COLUMN IF NOT EXISTS next_due_date date NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_next_due_date
  ON public.expenses (next_due_date)
  WHERE next_due_date IS NOT NULL;


-- ── 3. purchases: payment_due_date column (migration 0064) ──────────────────

ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS payment_due_date date NULL;

CREATE INDEX IF NOT EXISTS idx_purchases_payment_due_date
  ON public.purchases (payment_due_date)
  WHERE payment_due_date IS NOT NULL;


-- ── 4. admin_users: seed bereketfikre2021@gmail.com (migration 0065) ────────

INSERT INTO public.admin_users (user_id, email)
SELECT id, email
FROM auth.users
WHERE email = 'bereketfikre2021@gmail.com'
ON CONFLICT (user_id) DO NOTHING;


-- ── 5. execute_fund_transfer RPC — fix 'note' → 'description' ───────────────
-- The live function still uses the old column name 'note' which doesn't exist.

CREATE OR REPLACE FUNCTION public.execute_fund_transfer(
  p_business_id         uuid,
  p_amount              numeric(12,2),
  p_transfer_date       date          DEFAULT current_date,
  p_note                text          DEFAULT NULL,
  p_source_account      text          DEFAULT NULL,
  p_destination_account text          DEFAULT NULL,
  p_idempotency_key     uuid          DEFAULT gen_random_uuid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id              uuid := auth.uid();
  v_personal_workspace_id uuid;
  v_business_name         text;
  v_transfer_id           uuid;
  v_expense_id            uuid;
  v_income_id             uuid;
  v_existing              record;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be greater than zero';
  END IF;

  -- Verify business ownership
  SELECT name INTO v_business_name
  FROM public.businesses
  WHERE id = p_business_id AND owner_id = v_owner_id AND type <> 'personal';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found or not owned by caller';
  END IF;

  -- Resolve personal workspace
  SELECT personal_workspace_id INTO v_personal_workspace_id
  FROM public.user_profiles
  WHERE user_id = v_owner_id;
  IF v_personal_workspace_id IS NULL THEN
    RAISE EXCEPTION 'No personal workspace found for this account';
  END IF;

  -- Idempotency check
  SELECT id, business_expense_id, personal_income_id
    INTO v_existing
  FROM public.fund_transfers
  WHERE idempotency_key = p_idempotency_key
    AND owner_id = v_owner_id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'transfer_id',         v_existing.id,
      'business_expense_id', v_existing.business_expense_id,
      'personal_income_id',  v_existing.personal_income_id,
      'already_exists',      true
    );
  END IF;

  -- Insert fund_transfers row
  INSERT INTO public.fund_transfers (
    owner_id, business_id, personal_workspace_id,
    amount, currency, source_account, destination_account,
    transfer_date, note, status, idempotency_key
  )
  VALUES (
    v_owner_id, p_business_id, v_personal_workspace_id,
    p_amount, 'ETB', p_source_account, p_destination_account,
    p_transfer_date, p_note, 'completed', p_idempotency_key
  )
  RETURNING id INTO v_transfer_id;

  -- Business side: owner withdrawal expense (uses 'description', not 'note')
  INSERT INTO public.expenses (
    owner_id, business_id, title, category, amount, expense_date,
    description, fund_transfer_id, is_owner_withdrawal
  )
  VALUES (
    v_owner_id,
    p_business_id,
    'Owner Withdrawal' || CASE WHEN p_note IS NOT NULL THEN ' - ' || p_note ELSE '' END,
    'owner_withdrawal',
    p_amount,
    p_transfer_date,
    'Transfer to personal wallet. Ref: ' || v_transfer_id::text,
    v_transfer_id,
    true
  )
  RETURNING id INTO v_expense_id;

  -- Personal side: business income received
  INSERT INTO public.income_entries (
    owner_id, business_id, source, amount, note, received_at,
    fund_transfer_id, source_business_id, source_business_name, is_business_transfer
  )
  VALUES (
    v_owner_id,
    v_personal_workspace_id,
    'business_transfer',
    p_amount,
    'From ' || v_business_name || CASE WHEN p_note IS NOT NULL THEN ': ' || p_note ELSE '' END,
    (p_transfer_date::timestamptz + INTERVAL '0'),
    v_transfer_id,
    p_business_id,
    v_business_name,
    true
  )
  RETURNING id INTO v_income_id;

  -- Link transaction IDs back
  UPDATE public.fund_transfers
  SET business_expense_id = v_expense_id,
      personal_income_id  = v_income_id
  WHERE id = v_transfer_id;

  RETURN jsonb_build_object(
    'transfer_id',         v_transfer_id,
    'business_expense_id', v_expense_id,
    'personal_income_id',  v_income_id,
    'already_exists',      false
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.execute_fund_transfer(uuid, numeric, date, text, text, text, uuid) FROM public;
GRANT  EXECUTE ON FUNCTION public.execute_fund_transfer(uuid, numeric, date, text, text, text, uuid) TO authenticated;


-- ── 6. reverse_fund_transfer RPC — fix 'note' → 'description' ───────────────

CREATE OR REPLACE FUNCTION public.reverse_fund_transfer(
  p_transfer_id     uuid,
  p_reversal_note   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id      uuid := auth.uid();
  v_transfer      record;
  v_reversal_id   uuid;
  v_expense_id    uuid;
  v_income_id     uuid;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_transfer
  FROM public.fund_transfers
  WHERE id = p_transfer_id AND owner_id = v_owner_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transfer not found or not owned by caller';
  END IF;
  IF v_transfer.status = 'reversed' THEN
    RAISE EXCEPTION 'Transfer % has already been reversed', p_transfer_id;
  END IF;

  UPDATE public.fund_transfers
  SET status = 'reversed'
  WHERE id = p_transfer_id;

  INSERT INTO public.fund_transfers (
    owner_id, business_id, personal_workspace_id,
    amount, currency, transfer_date, note, status, reversal_of
  )
  VALUES (
    v_owner_id, v_transfer.business_id, v_transfer.personal_workspace_id,
    v_transfer.amount, v_transfer.currency,
    current_date,
    'Reversal of transfer ' || p_transfer_id::text ||
      CASE WHEN p_reversal_note IS NOT NULL THEN ': ' || p_reversal_note ELSE '' END,
    'reversed',
    p_transfer_id
  )
  RETURNING id INTO v_reversal_id;

  -- Business side: credit back via income entry
  INSERT INTO public.income_entries (
    owner_id, business_id, source, amount, note, received_at, fund_transfer_id
  )
  VALUES (
    v_owner_id, v_transfer.business_id,
    'other',
    v_transfer.amount,
    'Reversal of owner withdrawal (Transfer ' || p_transfer_id::text || ')',
    now(),
    v_reversal_id
  )
  RETURNING id INTO v_income_id;

  -- Personal side: reverse via expense (uses 'description', not 'note')
  INSERT INTO public.expenses (
    owner_id, business_id, title, category, amount, expense_date,
    description, fund_transfer_id
  )
  VALUES (
    v_owner_id, v_transfer.personal_workspace_id,
    'Reversal - Business transfer returned',
    'other',
    v_transfer.amount,
    current_date,
    'Reversal of business transfer ' || p_transfer_id::text,
    v_reversal_id
  )
  RETURNING id INTO v_expense_id;

  UPDATE public.fund_transfers
  SET business_expense_id = v_income_id,
      personal_income_id  = v_expense_id
  WHERE id = v_reversal_id;

  RETURN jsonb_build_object(
    'reversal_id', v_reversal_id,
    'original_id', p_transfer_id,
    'status',      'reversed'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.reverse_fund_transfer(uuid, text) TO authenticated;


-- ── 7. Receipts storage bucket ───────────────────────────────────────────────
-- Create the 'receipts' bucket if it doesn't exist so receipt photo
-- uploads don't silently fail.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  true,
  5242880,   -- 5 MB limit
  ARRAY['image/jpeg','image/png','image/webp','image/gif']
)
ON CONFLICT (id) DO NOTHING;

-- RLS: owners can upload to their own folder, anyone can read (public bucket)
DO $$ BEGIN
  CREATE POLICY "owners upload receipts"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
      bucket_id = 'receipts'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "public read receipts"
    ON storage.objects FOR SELECT
    TO public
    USING (bucket_id = 'receipts');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "owners delete own receipts"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
      bucket_id = 'receipts'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- ═══════════════════════════════════════════════════════════════════════════
-- 8. account_subscriptions table (migration 0055) ────────────────────────────
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.account_subscriptions (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             uuid        NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  plan                 text        NOT NULL DEFAULT 'standard'
                         CHECK (plan IN ('standard', 'pro', 'premium')),
  status               text        NOT NULL DEFAULT 'active'
                         CHECK (status IN ('active', 'pending_payment', 'grace', 'expired', 'cancelled')),
  trial_ends_at        timestamptz,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  grace_ends_at        timestamptz,
  cancelled_at         timestamptz,
  billing_cycle        text        CHECK (billing_cycle IN ('monthly', 'yearly')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_subscriptions_owner_id_idx
  ON public.account_subscriptions (owner_id);

ALTER TABLE public.account_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "owners select own account subscription"
    ON public.account_subscriptions FOR SELECT
    USING (owner_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Seed account_subscriptions from existing subscriptions (safe, no double-charge)
INSERT INTO public.account_subscriptions (owner_id, plan, status, trial_ends_at, current_period_start, current_period_end, billing_cycle)
SELECT DISTINCT ON (s.owner_id)
  s.owner_id,
  CASE WHEN s.plan = 'premium' AND s.status IN ('active', 'grace') THEN 'premium' ELSE 'standard' END,
  CASE WHEN s.status IN ('active','grace','expired','cancelled','pending_payment') THEN s.status ELSE 'active' END,
  s.trial_ends_at,
  s.current_period_start,
  s.current_period_end,
  NULL::text
FROM public.subscriptions s
ORDER BY s.owner_id,
  CASE s.status WHEN 'active' THEN 1 WHEN 'grace' THEN 2 WHEN 'pending_payment' THEN 3 WHEN 'expired' THEN 4 ELSE 5 END ASC,
  s.current_period_end DESC NULLS LAST
ON CONFLICT DO NOTHING;

-- Ensure every user who has businesses also has an account_subscriptions row
INSERT INTO public.account_subscriptions (owner_id, plan, status, trial_ends_at)
SELECT DISTINCT b.owner_id, 'standard', 'active', now() + INTERVAL '30 days'
FROM public.businesses b
WHERE NOT EXISTS (
  SELECT 1 FROM public.account_subscriptions a WHERE a.owner_id = b.owner_id
)
ON CONFLICT DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════════
-- 9. Add personal_workspace_id to user_profiles (migration 0055) ─────────────
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS personal_workspace_id uuid
    REFERENCES public.businesses(id) ON DELETE SET NULL;

-- Backfill: point each user to their existing personal workspace
UPDATE public.user_profiles up
SET personal_workspace_id = (
  SELECT b.id FROM public.businesses b
  WHERE b.owner_id = up.user_id AND b.type = 'personal'
  ORDER BY b.created_at ASC LIMIT 1
)
WHERE up.personal_workspace_id IS NULL;


-- ═══════════════════════════════════════════════════════════════════════════
-- 10. account_billing_options table (migration 0056) ─────────────────────────
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.account_billing_options (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  plan             text        NOT NULL CHECK (plan IN ('standard', 'pro', 'premium')),
  billing_cycle    text        NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly', 'quarterly', 'half_yearly')),
  price_etb        numeric(10,2) NOT NULL CHECK (price_etb > 0),
  is_active        boolean     NOT NULL DEFAULT true,
  is_featured      boolean     NOT NULL DEFAULT false,
  display_order    int         NOT NULL DEFAULT 0,
  badge_text       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan, billing_cycle)
);

-- Seed pricing rows
INSERT INTO public.account_billing_options (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text) VALUES
  ('standard', 'monthly',    500,   true, false, 1, NULL),
  ('standard', 'yearly',    5000,   true, false, 2, 'Save 17%'),
  ('pro',      'monthly',    800,   true, true,  3, 'Most popular'),
  ('pro',      'yearly',    8000,   true, false, 4, 'Save 17%'),
  ('premium',  'monthly',  1200,   true, false, 5, NULL),
  ('premium',  'yearly',  12000,   true, false, 6, 'Save 17%')
ON CONFLICT DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════════
-- 11. payment_submissions: add account columns (migration 0056) ───────────────
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.payment_submissions
  ADD COLUMN IF NOT EXISTS account_plan text
    CHECK (account_plan IN ('standard', 'pro', 'premium')),
  ADD COLUMN IF NOT EXISTS account_billing_option_id uuid
    REFERENCES public.account_billing_options(id) ON DELETE SET NULL;


-- ═══════════════════════════════════════════════════════════════════════════
-- 12. submit_account_payment() RPC (migration 0056) ───────────────────────────
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.submit_account_payment(
  p_account_billing_option_id uuid,
  p_payment_method            text,
  p_transaction_reference     text,
  p_screenshot_url            text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id  uuid := auth.uid();
  v_plan      text;
  v_cycle     text;
  v_price     numeric(10,2);
  v_sub_id    uuid;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT plan, billing_cycle, price_etb
    INTO v_plan, v_cycle, v_price
  FROM public.account_billing_options
  WHERE id = p_account_billing_option_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive billing option: %', p_account_billing_option_id;
  END IF;

  IF p_payment_method NOT IN ('telebirr', 'cbe_birr', 'bank_transfer') THEN
    RAISE EXCEPTION 'Invalid payment_method: %', p_payment_method;
  END IF;

  IF char_length(trim(p_transaction_reference)) < 4 THEN
    RAISE EXCEPTION 'transaction_reference too short';
  END IF;

  -- Mark account subscription as pending_payment
  INSERT INTO public.account_subscriptions (owner_id, plan, status)
  VALUES (v_owner_id, v_plan, 'pending_payment')
  ON CONFLICT (owner_id) DO UPDATE
    SET status     = 'pending_payment',
        updated_at = now()
  WHERE public.account_subscriptions.status NOT IN ('active', 'grace');

  -- Insert payment submission
  INSERT INTO public.payment_submissions (
    owner_id,
    plan,
    billing_cycle,
    amount_etb,
    payment_method,
    transaction_reference,
    screenshot_url,
    account_plan,
    account_billing_option_id,
    status
  )
  VALUES (
    v_owner_id,
    'premium',
    v_cycle,
    v_price,
    p_payment_method,
    p_transaction_reference,
    p_screenshot_url,
    v_plan,
    p_account_billing_option_id,
    'pending'
  )
  RETURNING id INTO v_sub_id;

  RETURN v_sub_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_account_payment(uuid, text, text, text) TO authenticated;


-- ═══════════════════════════════════════════════════════════════════════════
-- 13. get_account_billing_options() RPC (migration 0056) ──────────────────────
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.get_account_billing_options()
RETURNS TABLE (
  id            uuid,
  plan          text,
  billing_cycle text,
  price_etb     numeric,
  is_featured   boolean,
  display_order int,
  badge_text    text
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT id, plan, billing_cycle, price_etb, is_featured, display_order, badge_text
  FROM public.account_billing_options
  WHERE is_active = true
  ORDER BY display_order ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_account_billing_options() TO authenticated, anon;


-- ═══════════════════════════════════════════════════════════════════════════
-- 14. get_account_subscription() RPC (migration 0055) ────────────────────────
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.get_account_subscription()
RETURNS TABLE (
  id                   uuid,
  plan                 text,
  status               text,
  trial_ends_at        timestamptz,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  grace_ends_at        timestamptz,
  billing_cycle        text,
  created_at           timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  RETURN QUERY
  SELECT a.id, a.plan, a.status, a.trial_ends_at,
         a.current_period_start, a.current_period_end,
         a.grace_ends_at, a.billing_cycle, a.created_at
  FROM public.account_subscriptions a
  WHERE a.owner_id = v_owner_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_account_subscription() TO authenticated;



-- ═══════════════════════════════════════════════════════════════════════════
-- 15. Migration 0061: extend billing cycles to quarterly + biannual ───────────
-- ═══════════════════════════════════════════════════════════════════════════

-- Extend account_billing_options CHECK constraint
ALTER TABLE public.account_billing_options
  DROP CONSTRAINT IF EXISTS account_billing_options_billing_cycle_check;
ALTER TABLE public.account_billing_options
  ADD CONSTRAINT account_billing_options_billing_cycle_check
    CHECK (billing_cycle IN ('monthly', 'quarterly', 'biannual', 'yearly'));

-- Extend account_subscriptions CHECK constraint
ALTER TABLE public.account_subscriptions
  DROP CONSTRAINT IF EXISTS account_subscriptions_billing_cycle_check;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT account_subscriptions_billing_cycle_check
    CHECK (billing_cycle IS NULL OR billing_cycle IN ('monthly', 'quarterly', 'biannual', 'yearly'));

-- Extend payment_submissions billing_cycle CHECK constraint
ALTER TABLE public.payment_submissions
  DROP CONSTRAINT IF EXISTS payment_submissions_billing_cycle_check;
ALTER TABLE public.payment_submissions
  ADD CONSTRAINT payment_submissions_billing_cycle_check
    CHECK (billing_cycle IN ('monthly', 'quarterly', 'biannual', 'yearly'));

-- Seed quarterly and biannual pricing rows
INSERT INTO public.account_billing_options
  (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text)
VALUES
  ('standard', 'quarterly', 1350,  true, false, 3,  'Save 10%'),
  ('standard', 'biannual',  2500,  true, false, 4,  'Save 17%'),
  ('pro',      'quarterly', 2160,  true, false, 7,  'Save 10%'),
  ('pro',      'biannual',  4000,  true, false, 8,  'Save 17%'),
  ('premium',  'quarterly', 3240,  true, false, 11, 'Save 10%'),
  ('premium',  'biannual',  6000,  true, false, 12, 'Save 17%')
ON CONFLICT DO NOTHING;

-- Update display order for clean monthly/quarterly/biannual/yearly layout
UPDATE public.account_billing_options SET display_order = 1  WHERE plan = 'standard' AND billing_cycle = 'monthly';
UPDATE public.account_billing_options SET display_order = 2  WHERE plan = 'standard' AND billing_cycle = 'quarterly';
UPDATE public.account_billing_options SET display_order = 3  WHERE plan = 'standard' AND billing_cycle = 'biannual';
UPDATE public.account_billing_options SET display_order = 4  WHERE plan = 'standard' AND billing_cycle = 'yearly';
UPDATE public.account_billing_options SET display_order = 5  WHERE plan = 'pro'      AND billing_cycle = 'monthly';
UPDATE public.account_billing_options SET display_order = 6  WHERE plan = 'pro'      AND billing_cycle = 'quarterly';
UPDATE public.account_billing_options SET display_order = 7  WHERE plan = 'pro'      AND billing_cycle = 'biannual';
UPDATE public.account_billing_options SET display_order = 8  WHERE plan = 'pro'      AND billing_cycle = 'yearly';
UPDATE public.account_billing_options SET display_order = 9  WHERE plan = 'premium'  AND billing_cycle = 'monthly';
UPDATE public.account_billing_options SET display_order = 10 WHERE plan = 'premium'  AND billing_cycle = 'quarterly';
UPDATE public.account_billing_options SET display_order = 11 WHERE plan = 'premium'  AND billing_cycle = 'biannual';
UPDATE public.account_billing_options SET display_order = 12 WHERE plan = 'premium'  AND billing_cycle = 'yearly';

-- Seed site_settings with quarterly/biannual prices
INSERT INTO public.site_settings (key, value) VALUES
  ('acct_price_standard_quarterly', '1350'),
  ('acct_price_standard_biannual',  '2500'),
  ('acct_price_pro_quarterly',      '2160'),
  ('acct_price_pro_biannual',       '4000'),
  ('acct_price_premium_quarterly',  '3240'),
  ('acct_price_premium_biannual',   '6000')
ON CONFLICT (key) DO NOTHING;

-- Update submit_account_payment to accept quarterly/biannual billing cycles
CREATE OR REPLACE FUNCTION public.submit_account_payment(
  p_account_billing_option_id uuid,
  p_payment_method            text,
  p_transaction_reference     text,
  p_screenshot_url            text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id  uuid := auth.uid();
  v_plan      text;
  v_cycle     text;
  v_price     numeric(10,2);
  v_sub_id    uuid;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT plan, billing_cycle, price_etb
    INTO v_plan, v_cycle, v_price
  FROM public.account_billing_options
  WHERE id = p_account_billing_option_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive billing option: %', p_account_billing_option_id;
  END IF;

  IF p_payment_method NOT IN ('telebirr', 'cbe_birr', 'bank_transfer') THEN
    RAISE EXCEPTION 'Invalid payment_method: %', p_payment_method;
  END IF;

  IF char_length(trim(p_transaction_reference)) < 4 THEN
    RAISE EXCEPTION 'transaction_reference too short';
  END IF;

  INSERT INTO public.account_subscriptions (owner_id, plan, status)
  VALUES (v_owner_id, v_plan, 'pending_payment')
  ON CONFLICT (owner_id) DO UPDATE
    SET status     = 'pending_payment',
        updated_at = now()
  WHERE public.account_subscriptions.status NOT IN ('active', 'grace');

  INSERT INTO public.payment_submissions (
    owner_id, plan, billing_cycle, amount_etb,
    payment_method, transaction_reference, screenshot_url,
    account_plan, account_billing_option_id, status
  )
  VALUES (
    v_owner_id, 'premium', v_cycle, v_price,
    p_payment_method, p_transaction_reference, p_screenshot_url,
    v_plan, p_account_billing_option_id, 'pending'
  )
  RETURNING id INTO v_sub_id;

  RETURN v_sub_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_account_payment(uuid, text, text, text) FROM public;
GRANT  EXECUTE ON FUNCTION public.submit_account_payment(uuid, text, text, text) TO authenticated;


-- ═══════════════════════════════════════════════════════════════════════════
-- Done. All changes are idempotent — safe to run again if needed.
-- ═══════════════════════════════════════════════════════════════════════════