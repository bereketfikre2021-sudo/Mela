/**
 * MELA — post-0059 security verification probes (anonymous side).
 * Run after applying 0059. Every check must show DENIED/guarded.
 */
const url = process.argv[2]
const key = process.argv[3]

async function rpc(fn, args, label, expect) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args ?? {}),
  })
  const body = await r.text()
  const denied =
    r.status === 401 || r.status === 403 || r.status === 404 ||
    (r.status === 400 && /permission denied|Unauthorized/i.test(body)) ||
    (r.status === 200 && Array.isArray(JSON.parse(body)) && JSON.parse(body).length === 0)
  console.log(`${denied === expect ? 'PASS' : 'FAIL'} — ${label} :: HTTP ${r.status} ${body.slice(0, 90)}`)
}

const zero = '00000000-0000-0000-0000-000000000000'

await rpc('activate_subscription',
  { p_business_id: zero, p_billing_option_id: zero, p_payment_submission_id: null },
  'legacy 3-arg activation denied to anon', true)
await rpc('activate_subscription',
  { p_business_id: zero, p_plan: 'premium', p_billing_cycle: 'monthly', p_payment_submission_id: null },
  'legacy 4-arg activation denied to anon', true)
await rpc('activate_account_subscription',
  { p_owner_id: zero, p_plan: 'premium', p_billing_cycle: 'monthly', p_payment_submission_id: null },
  'account 4-arg activation denied to anon', true)
await rpc('activate_account_subscription',
  { p_owner_id: zero, p_account_billing_option_id: zero, p_payment_submission_id: null },
  'account 3-arg activation denied to anon', true)
await rpc('get_account_plan', { p_owner_id: zero }, 'get_account_plan denied to anon', true)
await rpc('get_account_billing_options', {}, 'public pricing still readable (regression)', false)
await rpc('get_fund_transfers', { p_business_id: null, p_limit: 1, p_offset: 0 }, 'fund transfer RPC still self-guarded', true)
