-- MELA 0044: Ensure avatar_url column exists on businesses.
-- Migration 0033 may not have been applied to all environments.
-- This is safe to run multiple times.

alter table public.businesses
  add column if not exists avatar_url text;
