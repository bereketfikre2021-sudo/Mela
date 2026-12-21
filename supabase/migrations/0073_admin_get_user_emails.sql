-- MELA 0073: Admin RPC to fetch email for all users from auth.users.
--
-- The admin panel needs to show user emails. auth.users is not accessible
-- via PostgREST directly (it's in the auth schema). This SECURITY DEFINER
-- function reads from auth.users and is callable only by is_admin().
--
-- Returns a JSON array of {user_id, email} rows.
-- ──────────────────────────────────────────────────────────────────────────

create or replace function public.admin_get_user_emails()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Permission denied';
  end if;

  select jsonb_agg(
    jsonb_build_object('user_id', id, 'email', email)
  )
  into v_result
  from auth.users;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

revoke all on function public.admin_get_user_emails() from public, anon;
grant execute on function public.admin_get_user_emails() to authenticated;
