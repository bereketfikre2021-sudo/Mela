-- ── Fix execute_fund_transfer and reverse_fund_transfer RPCs ──────────────────
-- Run this in the Supabase SQL editor to redeploy the corrected functions.
-- The only change from the original: expenses uses 'description' not 'note'.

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
      'transfer_id',         v_existing.id,
      'business_expense_id', v_existing.business_expense_id,
      'personal_income_id',  v_existing.personal_income_id,
      'already_exists',      true
    );
  end if;

  -- Insert fund_transfers row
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

  -- Business side: owner withdrawal expense
  insert into public.expenses (
    owner_id, business_id, title, category, amount, expense_date,
    description, fund_transfer_id, is_owner_withdrawal
  )
  values (
    v_owner_id,
    p_business_id,
    'Owner Withdrawal' || case when p_note is not null then ' - ' || p_note else '' end,
    'owner_withdrawal',
    p_amount,
    p_transfer_date,
    'Transfer to personal wallet. Ref: ' || v_transfer_id::text,
    v_transfer_id,
    true
  )
  returning id into v_expense_id;

  -- Personal side: business income received
  insert into public.income_entries (
    owner_id, business_id, source, amount, note, received_at,
    fund_transfer_id, source_business_id, source_business_name, is_business_transfer
  )
  values (
    v_owner_id,
    v_personal_workspace_id,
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

  -- Link transaction IDs back to the transfer row
  update public.fund_transfers
  set business_expense_id = v_expense_id,
      personal_income_id  = v_income_id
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


-- ── reverse_fund_transfer ─────────────────────────────────────────────────────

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

  -- Mark original as reversed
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

  -- Business side: credit back via income entry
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

  -- Personal side: reverse the income via expense
  insert into public.expenses (
    owner_id, business_id, title, category, amount, expense_date,
    description, fund_transfer_id
  )
  values (
    v_owner_id, v_transfer.personal_workspace_id,
    'Reversal - Business transfer returned',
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
    'reversal_id', v_reversal_id,
    'original_id', p_transfer_id,
    'status',      'reversed'
  );
end;
$$;

grant execute on function public.reverse_fund_transfer(uuid, text) to authenticated;
