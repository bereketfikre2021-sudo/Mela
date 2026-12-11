-- 0064_purchase_due_date.sql
-- Add payment_due_date to purchases for supplier credit terms tracking.
-- Existing rows default to null (no due date = cash on delivery).

ALTER TABLE purchases
  ADD COLUMN IF NOT EXISTS payment_due_date date NULL;

CREATE INDEX IF NOT EXISTS idx_purchases_payment_due_date
  ON purchases (payment_due_date)
  WHERE payment_due_date IS NOT NULL;

COMMENT ON COLUMN purchases.payment_due_date IS
  'Date by which the supplier must be paid (credit terms). NULL = paid immediately.';
