/**
 * MELA STAGING RPC TESTS — scenarios needing an authenticated user session.
 *
 * Covers: transfer execution + linked records, duplicate submission
 * (idempotency), reversal net-zero, multiple businesses → one personal,
 * personal workspace protection (set_business_active), RLS isolation.
 *
 * PREREQUISITES (all on STAGING — never the production project):
 *   1. Migrations 0055–0058 applied.
 *   2. A disposable test user created (email confirmed) with at least one
 *      business workspace. Easiest: sign up in the staging app and complete
 *      onboarding option B once.
 *   3. Run:  node rpc_tests.mjs <STAGING_URL> <ANON_KEY> <TEST_EMAIL> <TEST_PASSWORD>
 *
 * It uses only the anon key + the test user's own session, so every call is
 * subject to RLS exactly as production traffic would be.
 */

const [url, anonKey, email, password] = process.argv.slice(2)
if (!url || !anonKey || !email || !password) {
  console.error('usage: node rpc_tests.mjs <url> <anonKey> <email> <password>')
  process.exit(1)
}

let session = null
const results = []
function record(scenario, pass, detail) {
  results.push({ scenario, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} — ${scenario}${detail ? ' :: ' + detail : ''}`)
}

async function supabase(method, path, body, auth = true) {
  const headers = { apikey: anonKey, 'Content-Type': 'application/json' }
  if (auth && session) headers.Authorization = `Bearer ${session.access_token}`
  else headers.Authorization = `Bearer ${anonKey}`
  const res = await fetch(`${url}${path}`, {
    method, headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* raw */ }
  return { status: res.status, json, text }
}

async function rpc(name, args) {
  return supabase('POST', `/rest/v1/rpc/${name}`, args)
}

async function main() {
  // ── Sign in ────────────────────────────────────────────────────────────────
  const login = await supabase('POST', '/auth/v1/token?grant_type=password',
    { email, password }, false)
  if (login.status !== 200) {
    console.error('Cannot sign in — check test credentials. HTTP', login.status)
    process.exit(1)
  }
  session = login.json
  const ownerId = session.user.id
  console.log(`signed in as ${email} (${ownerId})`)

  // ── Discover workspaces via RLS-scoped read ────────────────────────────────
  const bizRes = await supabase('GET',
    '/rest/v1/businesses?select=id,name,type,is_active')
  const businesses = bizRes.json ?? []
  const personal = businesses.find(b => b.type === 'personal')
  const bizA = businesses.find(b => b.type !== 'personal')
  const bizB = businesses.filter(b => b.type !== 'personal')[1]
  if (!personal) record('R5 setup', false, 'no personal workspace — was 0055 applied & provisioned?')
  if (!bizA)  { record('R1 setup', false, 'test user needs at least one business'); }

  // ═ R4: set_business_active refuses Personal ═════════════════════════════════
  if (personal) {
    const r = await rpc('set_business_active', { p_business_id: personal.id, p_is_active: false })
    record('R4 personal cannot be deactivated',
      r.status >= 400, `HTTP ${r.status} ${r.json?.message ?? ''}`.trim())
  }

  // ═ R1: execute transfer + linked records ══════════════════════════════════
  if (bizA) {
    const key = crypto.randomUUID()
    const r = await rpc('execute_fund_transfer', {
      p_business_id: bizA.id, p_amount: 300, p_transfer_date: new Date().toISOString().slice(0, 10),
      p_note: 'staging test R1', p_source_account: null, p_destination_account: null,
      p_idempotency_key: key,
    })
    const ok = r.status === 200 && r.json?.transfer_id && !r.json?.already_exists
    record('R1 transfer executes, both sides linked', !!ok,
      ok ? `transfer=${r.json.transfer_id} expense=${r.json.business_expense_id} income=${r.json.personal_income_id}` : `HTTP ${r.status} ${r.json?.message ?? r.text}`)

    // Verify linkage: both transaction rows share the transfer id
    if (ok) {
      const expRes = await supabase('GET',
        `/rest/v1/expenses?select=id,fund_transfer_id,is_owner_withdrawal,category&fund_transfer_id=eq.${r.json.transfer_id}`)
      const incRes = await supabase('GET',
        `/rest/v1/income_entries?select=id,fund_transfer_id,source,is_business_transfer,source_business_id&fund_transfer_id=eq.${r.json.transfer_id}`)
      const exp = expRes.json?.[0]
      const inc = incRes.json?.[0]
      record('R1b linked rows carry transfer id + flags',
        !!exp && !!inc && exp.is_owner_withdrawal === true && exp.category === 'owner_withdrawal'
          && inc.is_business_transfer === true && inc.source === 'business_transfer'
          && inc.source_business_id === bizA.id,
        `expense=${JSON.stringify(exp)} income=${JSON.stringify(inc)}`)

      // ═ R2: duplicate submission (same idempotency key) ═══════════════
      const dup = await rpc('execute_fund_transfer', {
        p_business_id: bizA.id, p_amount: 300, p_transfer_date: new Date().toISOString().slice(0, 10),
        p_note: 'staging test R1', p_source_account: null, p_destination_account: null,
        p_idempotency_key: key,
      })
      record('R2 idempotency — no duplicate',
        dup.status === 200 && dup.json?.already_exists === true && dup.json?.transfer_id === r.json.transfer_id,
        `HTTP ${dup.status} ${JSON.stringify(dup.json)}`)

      // ═ R3: reversal net-zero ═════════════════════════════════════════
      const rev = await rpc('reverse_fund_transfer', {
        p_transfer_id: r.json.transfer_id, p_reversal_note: 'staging test R3',
      })
      record('R3 reversal accepted', rev.status === 200,
        `HTTP ${rev.status} ${rev.json?.message ?? ''}`.trim())

      if (rev.status === 200) {
        // Re-reversal must be rejected
        const rev2 = await rpc('reverse_fund_transfer', {
          p_transfer_id: r.json.transfer_id, p_reversal_note: 'should fail',
        })
        record('R3b double-reversal rejected', rev2.status >= 400,
          `HTTP ${rev2.status} ${rev2.json?.message ?? ''}`.trim())

        // Net-zero: sum of transfers-involving entries per side should cancel
        const expSum = await supabase('GET',
          `/rest/v1/expenses?select=amount&business_id=eq.${bizA.id}&fund_transfer_id=not.is.null`)
        const incSum = await supabase('GET',
          `/rest/v1/income_entries?select=amount&business_id=eq.${bizA.id}&fund_transfer_id=not.is.null`)
        const personalExp = await supabase('GET',
          `/rest/v1/expenses?select=amount&business_id=eq.${personal.id}&fund_transfer_id=not.is.null`)
        const personalInc = await supabase('GET',
          `/rest/v1/income_entries?select=amount&business_id=eq.${personal.id}&fund_transfer_id=not.is.null`)
        const sum = a => (a.json ?? []).reduce((s, r) => s + Number(r.amount), 0)
        const bizNet   = sum(incSum) - sum(expSum)     // reversal income − withdrawal expense
        const persNet  = sum(personalInc) - sum(personalExp) // transfer income − reversal expense
        record('R3c both sides net zero after reversal',
          Math.abs(bizNet) < 0.005 && Math.abs(persNet) < 0.005,
          `business net=${bizNet.toFixed(2)} personal net=${persNet.toFixed(2)}`)
      }
    }
  }

  // ═ R8: multiple businesses → one personal ═════════════════════════════════
  if (bizA && bizB && personal) {
    const [rA, rB] = await Promise.all([
      rpc('execute_fund_transfer', {
        p_business_id: bizA.id, p_amount: 100,
        p_transfer_date: new Date().toISOString().slice(0, 10),
        p_note: 'multi-biz A', p_idempotency_key: crypto.randomUUID(),
      }),
      rpc('execute_fund_transfer', {
        p_business_id: bizB.id, p_amount: 150,
        p_transfer_date: new Date().toISOString().slice(0, 10),
        p_note: 'multi-biz B', p_idempotency_key: crypto.randomUUID(),
      }),
    ])
    const both = rA.status === 200 && rB.status === 200
      && rA.json?.transfer_id !== rB.json?.transfer_id
    record('R8 two businesses transfer to one personal', !!both,
      both ? `A=${rA.json.transfer_id} B=${rB.json.transfer_id}` : `A:${rA.status} B:${rB.status}`)

    if (both) {
      const hist = await rpc('get_fund_transfers', { p_business_id: null, p_limit: 10, p_offset: 0 })
      const rows = Array.isArray(hist.json) ? hist.json : []
      const withNames = rows.filter(t => t.business_name).length
      record('R8b history shows originating business per transfer',
        hist.status === 200 && rows.length >= 2 && withNames >= 2,
        `rows=${rows.length} withName=${withNames}`)
    }
  }

  // ═ R9: RLS isolation — anonymous cannot read transfers ═══════════════════
  const anonRead = await supabase('GET', '/rest/v1/fund_transfers?select=*&limit=1', null, false)
  record('R9 RLS blocks anonymous reads', anonRead.status !== 200 || (anonRead.json ?? []).length === 0,
    `HTTP ${anonRead.status}`)

  // ── Summary ────────────────────────────────────────────────────────────────
  const failed = results.filter(r => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
}

main().catch(e => { console.error(e); process.exit(1) })
