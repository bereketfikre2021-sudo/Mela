/**
 * /api/notify — MELA admin Telegram notifications
 *
 * Called by Supabase Database Webhooks on:
 *   - businesses INSERT       → new business / new sign-up
 *   - payment_submissions INSERT/UPDATE → payment submitted / approved / rejected
 *   - account_subscriptions UPDATE      → subscription expired
 *
 * Authentication: Supabase sends x-notify-secret header.
 * Calls Telegram Bot API directly — no third-party relay.
 */

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
const TELEGRAM_CHAT_ID   = process.env.TELEGRAM_CHAT_ID
const NOTIFY_SECRET      = process.env.NOTIFY_SECRET

// ── Telegram sender ───────────────────────────────────────────────────────────

async function sendTelegram(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.warn('[notify] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set')
    return
  }
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id:                  TELEGRAM_CHAT_ID,
      text,
      parse_mode:               'HTML',
      disable_web_page_preview: true,
    }),
  })
  if (!res.ok) {
    const err = await res.text()
    console.error('[notify] Telegram error:', res.status, err)
  }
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
    timeZone: 'Africa/Addis_Ababa',
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

// ── Message builders ──────────────────────────────────────────────────────────

function buildMessage(table, record, oldRecord) {
  // ── New business / new sign-up ──────────────────────────────────────────────
  if (table === 'businesses') {
    if (record.type === 'personal') {
      return [
        `🆕 <b>New Sign-Up</b>`,
        ``,
        `👤 ${esc(record.owner_name)}`,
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
      `📞 ${esc(record.phone)}`,
      `🕐 ${timestamp()}`,
    ].join('\n')
  }

  // ── Payment submissions ─────────────────────────────────────────────────────
  if (table === 'payment_submissions') {
    // UPDATE: status changed
    if (oldRecord) {
      if (record.status === 'approved' && oldRecord.status !== 'approved') {
        return [
          `✅ <b>Payment Approved</b>`,
          ``,
          `💰 <b>${fmtETB(record.amount_etb)}</b> · ${esc(record.account_plan ?? record.plan)} · ${esc(record.billing_cycle)}`,
          `🆔 <code>${String(record.id).slice(0, 8)}…</code>`,
          `🕐 ${timestamp()}`,
        ].join('\n')
      }
      if (record.status === 'rejected' && oldRecord.status !== 'rejected') {
        return [
          `❌ <b>Payment Rejected</b>`,
          ``,
          `💰 ${fmtETB(record.amount_etb)} · ${esc(record.account_plan ?? record.plan)}`,
          record.reviewer_notes ? `📝 <i>${esc(record.reviewer_notes)}</i>` : null,
          `🆔 <code>${String(record.id).slice(0, 8)}…</code>`,
          `🕐 ${timestamp()}`,
        ].filter(Boolean).join('\n')
      }
      // Any other status update — skip
      return null
    }

    // INSERT: new submission
    return [
      `💳 <b>Payment Submitted — Needs Review</b>`,
      ``,
      `💰 <b>${fmtETB(record.amount_etb)}</b> · ${esc(record.account_plan ?? record.plan)} · ${esc(record.billing_cycle)}`,
      `📱 via ${esc((record.payment_method ?? '').replace(/_/g, ' '))}`,
      `🆔 <code>${String(record.id).slice(0, 8)}…</code>`,
      `🕐 ${timestamp()}`,
      ``,
      `👉 Review at /admin/payments`,
    ].join('\n')
  }

  // ── Account subscription expired ────────────────────────────────────────────
  if (table === 'account_subscriptions') {
    if (record.status === 'expired' && oldRecord?.status !== 'expired') {
      return [
        `⏰ <b>Subscription Expired</b>`,
        ``,
        `📋 Plan: ${esc(record.plan)}`,
        `🆔 Owner: <code>${String(record.owner_id).slice(0, 8)}…</code>`,
        `🕐 ${timestamp()}`,
      ].join('\n')
    }
    return null
  }

  return null
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  // Only accept POST
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Verify shared secret
  const secret = req.headers['x-notify-secret']
  if (NOTIFY_SECRET && secret !== NOTIFY_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    // Supabase webhook payload shape:
    // { type: 'INSERT'|'UPDATE'|'DELETE', table, schema, record, old_record }
    const { type, table, record, old_record } = req.body

    if (!record) {
      return res.status(400).json({ error: 'No record in payload' })
    }

    const message = buildMessage(table, record, type === 'UPDATE' ? old_record : null)

    if (message) {
      await sendTelegram(message)
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[notify] Error:', err)
    return res.status(500).json({ error: err.message })
  }
}
