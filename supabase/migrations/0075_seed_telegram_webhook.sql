-- MELA 0075: Ensure telegram_webhook_url and telegram_webhook_secret
-- rows exist in site_settings so the admin panel can configure them.
-- Values are left empty here — fill them via Admin → Settings.
insert into public.site_settings (key, value) values
  ('telegram_webhook_url',    ''),
  ('telegram_webhook_secret', '')
on conflict (key) do nothing;
