/**
 * /api/notify — MELA admin Telegram notifications
 *
 * Called by Supabase Database Webhooks on:
 *   - businesses INSERT            → new sign-up / new business
 *   - payment_submissions INSERT   → payment submitted
 *   - payment_submissions UPDATE   → payment approved / rejected
 *   - account_subscriptions UPDATE → subscription expired
 *
 * Authentication: Supabase sends x-notify-secret header.
 * Calls Telegram Bot API directly — no third-party relay.
 */

const TELEGRAM_BOT_TOKEN     = process.env.TELEGRAM_BOT_TOKEN
const TELEGRAM_CHAT_ID       = process.env.TELEGRAM_CHAT_ID
const NOTIFY_SECRET          = process.env.NOTIFY_SECRET
// Try both prefixed and unprefixed — Vercel env vars may use either name
const SUPABASE_URL           = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SUPABASE_SERVICE_ROLE  = process.env.SUPABASE_SERVICE_ROLE_KEY

// ── Fetch email from auth.users ───────────────────────────────────────────────

async function getEmail(ownerId) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE || !ownerId) {
    console.warn('[notify] getEmail skipped — missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. URL:', !!SUPABASE_URL, 'KEY:', !!SUPABASE_SERVICE_ROLE)
    return null
  }
  try {
    const res = await fetch(
      `${SUPABASE_URL}/auth/v1/admin/users/${ownerId}`,
      {
        headers: {
          apikey:        SUPABASE_SERVICE_ROLE,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE}`,
        },
      }
    )
    if (!res.ok) {
      console.error('[notify] getEmail HTTP error:', res.status, await res.text())
      return null
    }
    const data = await res.json()
    return data.email ?? null
  } catch (e) {
    console.error('[notify] getEmail exception:', e.message)
    return null
  }
}

// ── Telegram sender ───────────────────────────────────────────────────────────

async function sendTelegram(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.warn('[notify] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set')
    return
  }
  const res = await fetch(
    `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        chat_id:                  TELEGRAM_CHAT_ID,
        text,
        parse_mode:               'HTML',
        disable_web_page_preview: true,
      }),
    }
  )
  if (!res.ok) console.error('[notify] Telegram error:', res.status, await res.text())
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(s) {
  return (s ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function fmtETB(n) {
  if (n == null) return '—'
  return `ETB ${Number(n).toLocaleString('en-ET', { minimumFractionDigits: 2 })}`
}

function timestamp() {
  return new Date().toLocaleString('en-ET', {
    timeZone:  'Africa/Addis_Ababa',
    year:      'numeric',
    month:     'short',
    day:       'numeric',
    hour:      '2-digit',
    minute:    '2-digit',
  })
}

// ── Message builders ──────────────────────────────────────────────────────────

async function buildMessage(table, record, oldRecord) {

  // ── businesses INSERT ───────────────────────────────────────────────────────
  if (table === 'businesses') {
    const email = await getEmail(record.owner_id)

    if (record.type === 'personal') {
      return [
        `🆕 <b>New Sign-Up</b>`,
        ``,
        `👤 ${esc(record.owner_name)}`,
        `📧 ${esc(email)}`,
        `📞 ${esc(record.phone)}`,
        `🕐 ${timestamp()}`,
      ].join('\n')
    }

    return [
      `🏪 <b>New Business Created</b>`,
      ``,
      `📦 <b>${esc(record.name)}</b>`,
      `🏷 ${esc(record.type)}${record.subtype ? ' › ' + esc(record.subtype) : ''}`,
      `👤 ${esc(record.owner_name)}`,
      `📧 ${esc(email)}`,
      `📞 ${esc(record.phone)}`,
      `🕐 ${timestamp()}`,
    ].join('\n')
  }

  // ── payment_submissions ─────────────────────────────────────────────────────
  if (table === 'payment_submissions') {
    const email = await getEmail(record.owner_id)

    // UPDATE — only fire when status actually changes
    if (oldRecord) {
      if (record.status === 'approved' && oldRecord.status !== 'approved') {
        return [
          `✅ <b>Payment Approved</b>`,
          ``,
          `💰 <b>${fmtETB(record.amount_etb)}</b> · ${esc(record.account_plan ?? record.plan)} · ${esc(record.billing_cycle)}`,
          `📧 ${esc(email)}`,
          `🆔 <code>${String(record.id).slice(0, 8)}…</code>`,
          `🕐 ${timestamp()}`,
        ].join('\n')
      }

      if (record.status === 'rejected' && oldRecord.status !== 'rejected') {
        return [
          `❌ <b>Payment Rejected</b>`,
          ``,
          `💰 ${fmtETB(record.amount_etb)} · ${esc(record.account_plan ?? record.plan)}`,
          `📧 ${esc(email)}`,
          record.reviewer_notes ? `📝 <i>${esc(record.reviewer_notes)}</i>` : null,
          `🆔 <code>${String(record.id).slice(0, 8)}…</code>`,
          `🕐 ${timestamp()}`,
        ].filter(Boolean).join('\n')
      }

      // Any other update — skip
      return null
    }

    // INSERT — new submission
    return [
      `💳 <b>Payment Submitted — Needs Review</b>`,
      ``,
      `💰 <b>${fmtETB(record.amount_etb)}</b> · ${esc(record.account_plan ?? record.plan)} · ${esc(record.billing_cycle)}`,
      `📱 via ${esc((record.payment_method ?? '').replace(/_/g, ' '))}`,
      `📧 ${esc(email)}`,
      `🆔 <code>${String(record.id).slice(0, 8)}…</code>`,
      `🕐 ${timestamp()}`,
      ``,
      `👉 Review at /admin/payments`,
    ].join('\n')
  }

  // ── account_subscriptions UPDATE ────────────────────────────────────────────
  if (table === 'account_subscriptions') {
    if (record.status === 'expired' && oldRecord?.status !== 'expired') {
      const email = await getEmail(record.owner_id)
      return [
        `⏰ <b>Subscription Expired</b>`,
        ``,
        `📋 Plan: ${esc(record.plan)}`,
        `📧 ${esc(email)}`,
        `🆔 <code>${String(record.owner_id).slice(0, 8)}…</code>`,
        `🕐 ${timestamp()}`,
      ].join('\n')
    }
    return null
  }

  return null
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const secret = req.headers['x-notify-secret']
  if (NOTIFY_SECRET && secret !== NOTIFY_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const { type, table, record, old_record } = req.body

    if (!record) {
      return res.status(400).json({ error: 'No record in payload' })
    }

    const message = await buildMessage(
      table,
      record,
      type === 'UPDATE' ? old_record : null
    )

    if (message) {
      await sendTelegram(message)
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[notify] Error:', err)
    return res.status(500).json({ error: err.message })
  }
}
