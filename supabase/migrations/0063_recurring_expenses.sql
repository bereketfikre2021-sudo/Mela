-- 0063_recurring_expenses.sql
-- Add recurrence support to the expenses table.
-- Existing rows default to 'none' / null — no data migration needed.

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS recurrence       text    NOT NULL DEFAULT 'none'
    CHECK (recurrence IN ('none','daily','weekly','monthly','yearly')),
  ADD COLUMN IF NOT EXISTS next_due_date    date    NULL;

-- Index so the "due today" query is fast
CREATE INDEX IF NOT EXISTS idx_expenses_next_due_date
  ON expenses (next_due_date)
  WHERE next_due_date IS NOT NULL;

COMMENT ON COLUMN expenses.recurrence IS
  'How often this expense repeats: none | daily | weekly | monthly | yearly';
COMMENT ON COLUMN expenses.next_due_date IS
  'Next date this recurring expense should be recorded (YYYY-MM-DD).';
