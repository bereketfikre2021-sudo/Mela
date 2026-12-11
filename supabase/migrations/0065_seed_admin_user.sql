-- MELA 0065: Seed admin user bereketfikre2021@gmail.com.
--
-- This migration finds the auth.users row by email and inserts a row into
-- admin_users. If the email is not found (user hasn't signed up yet), the
-- insert is skipped. Run this migration AFTER the user has signed in at least
-- once with Google OAuth.
--
-- Idempotent: ON CONFLICT DO NOTHING ensures re-running is safe.

INSERT INTO public.admin_users (user_id, email)
SELECT id, email
FROM auth.users
WHERE email = 'bereketfikre2021@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

