-- ── Diagnostic: paste this in Supabase SQL Editor to find the exact problem ──
-- Run each section separately and report the output.

-- 1. Check account_billing_options exists and has rows
SELECT id, plan, billing_cycle, price_etb, is_active
FROM public.account_billing_options
ORDER BY plan, billing_cycle;

-- 2. Check payment_submissions columns exist
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'payment_submissions'
ORDER BY ordinal_position;

-- 3. Check all CHECK constraints on payment_submissions
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.payment_submissions'::regclass
  AND contype = 'c';

-- 4. Check the submit_account_payment function exists and its signature
SELECT proname, pg_get_function_arguments(oid), prosrc
FROM pg_proc
WHERE proname = 'submit_account_payment';

-- 5. Check account_subscriptions exists and your row
SELECT owner_id, plan, status, trial_ends_at, billing_cycle
FROM public.account_subscriptions
WHERE owner_id = auth.uid();

-- 6. Check the billing_cycle constraint on account_billing_options
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.account_billing_options'::regclass
  AND contype = 'c';
