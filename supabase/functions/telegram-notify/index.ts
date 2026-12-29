/**
 * telegram-notify — Supabase Edge Function (Deno)
 *
 * Sends structured Telegram messages to your admin chat when MELA events occur.
 * Called by database webhooks (pg_net) or directly from server-side logic.
 *
 * Events handled:
 *   new_signup        — New user registered
 *   new_business      — New business workspace created
 *   payment_submitted — User submitted a payment screenshot
 *   payment_approved  — Admin approved a payment
 *   payment_rejected  — Admin rejected a payment
 *   subscription_expired — Subscription expired
 *   personal_created  — Personal workspace provisioned
 *
 * Security:
 *   Requests must include the WEBHOOK_SECRET header matching the env var.
 *   The function never reads user passwords or financial data beyond what
 *   is explicitly listed in the event payload.
 *
 * Environment variables required (set in Supabase Dashboard → Edge Functions → Secrets):
 *   TELEGRAM_BOT_TOKEN   — Bot token from @BotFather  e.g. 123456:ABC-DEF...
 *   TELEGRAM_CHAT_ID     — Your admin chat/channel id  e.g. -1001234567890
 *   WEBHOOK_SECRET       — Random secret to authenticate callers
 *   SUPABASE_URL         — Injected automatically by Supabase
 *   SUPABASE_SERVICE_ROLE_KEY — Injected automatically by Supabase
 */

const BOT_TOKEN    = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const CHAT_ID      = Deno.env.get('TELEGRAM_CHAT_ID')!
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') ?? ''

// ── Telegram API ──────────────────────────────────────────────────────────────

async function sendTelegram(text: string): Promise<void> {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.warn('[telegram-notify] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — skipping.')
    return
  }
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id:    CHAT_ID,
      text,
      parse_mode: 'HTML',
      // Disable link preview so long URLs don't clutter the message
      disable_web_page_preview: true,
    }),
  })
  if (!res.ok) {
    const err = await res.text()
    console.error('[telegram-notify] Telegram API error:', res.status, err)
  }
}

// ── Message formatters ────────────────────────────────────────────────────────

function esc(s: string | null | undefined): string {
  // Escape HTML special chars for Telegram HTML parse mode
  return (s ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function fmtETB(n: number | null | undefined): string {
  if (n == null) return '—'
  return `ETB ${Number(n).toLocaleString('en-ET', { minimumFractionDigits: 2 })}`
}

function timestamp(): string {
  return new Date().toLocaleString('en-ET', {
    timeZone: 'Africa/Addis_Ababa',
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

// ── Event payload types ───────────────────────────────────────────────────────

interface NewSignupPayload {
  event: 'new_signup'
  user_id: string
  email: string
  joined_at: string
}

interface NewBusinessPayload {
  event: 'new_business'
  owner_email: string
  business_name: string
  business_type: string
  business_subtype: string | null
  owner_name: string
  phone: string
}

interface PaymentSubmittedPayload {
  event: 'payment_submitted'
  owner_email: string
  owner_name: string
  plan: string
  account_plan: string | null
  billing_cycle: string
  amount_etb: number
  payment_method: string
  submission_id: string
}

interface PaymentApprovedPayload {
  event: 'payment_approved'
  owner_email: string
  owner_name: string
  plan: string
  account_plan: string | null
  billing_cycle: string
  amount_etb: number
  submission_id: string
}

interface PaymentRejectedPayload {
  event: 'payment_rejected'
  owner_email: string
  owner_name: string
  plan: string
  amount_etb: number
  reviewer_notes: string | null
  submission_id: string
}

interface SubscriptionExpiredPayload {
  event: 'subscription_expired'
  owner_email: string
  owner_name: string
  plan: string
  expired_at: string
}

interface PersonalCreatedPayload {
  event: 'personal_created'
  owner_email: string
  owner_name: string
}

type EventPayload =
  | NewSignupPayload
  | NewBusinessPayload
  | PaymentSubmittedPayload
  | PaymentApprovedPayload
  | PaymentRejectedPayload
  | SubscriptionExpiredPayload
  | PersonalCreatedPayload

// ── Message builders ──────────────────────────────────────────────────────────

function buildMessage(payload: EventPayload): string {
  switch (payload.event) {

    case 'new_signup':
      return [
        `🆕 <b>New Sign-Up</b>`,
        ``,
        `📧 ${esc(payload.email)}`,
        `🆔 <code>${payload.user_id.slice(0, 8)}…</code>`,
        `🕐 ${timestamp()}`,
      ].join('\n')

    case 'new_business':
      return [
        `🏪 <b>New Business Created</b>`,
        ``,
        `📦 <b>${esc(payload.business_name)}</b>`,
        `🏷 ${esc(payload.business_type)}${payload.business_subtype ? ' › ' + esc(payload.business_subtype) : ''}`,
        `👤 ${esc(payload.owner_name)}`,
        `📧 ${esc(payload.owner_email)}`,
        `📞 ${esc(payload.phone)}`,
        `🕐 ${timestamp()}`,
      ].join('\n')

    case 'payment_submitted': {
      const planLabel = payload.account_plan
        ? `${payload.account_plan} (account)`
        : payload.plan
      return [
        `💳 <b>Payment Submitted — Needs Review</b>`,
        ``,
        `💰 <b>${fmtETB(payload.amount_etb)}</b> · ${esc(planLabel)} · ${esc(payload.billing_cycle)}`,
        `📱 via ${esc(payload.payment_method.replace('_', ' '))}`,
        `👤 ${esc(payload.owner_name)}`,
        `📧 ${esc(payload.owner_email)}`,
        `🆔 <code>${payload.submission_id.slice(0, 8)}…</code>`,
        `🕐 ${timestamp()}`,
        ``,
        `👉 <a href="https://solution.et/admin/payments">Review payment →</a>`,
      ].join('\n')
    }

    case 'payment_approved': {
      const planLabel = payload.account_plan
        ? `${payload.account_plan} (account)`
        : payload.plan
      return [
        `✅ <b>Payment Approved</b>`,
        ``,
        `💰 <b>${fmtETB(payload.amount_etb)}</b> · ${esc(planLabel)} · ${esc(payload.billing_cycle)}`,
        `👤 ${esc(payload.owner_name)}`,
        `📧 ${esc(payload.owner_email)}`,
        `🆔 <code>${payload.submission_id.slice(0, 8)}…</code>`,
        `🕐 ${timestamp()}`,
      ].join('\n')
    }

    case 'payment_rejected':
      return [
        `❌ <b>Payment Rejected</b>`,
        ``,
        `💰 ${fmtETB(payload.amount_etb)} · ${esc(payload.plan)}`,
        `👤 ${esc(payload.owner_name)}`,
        `📧 ${esc(payload.owner_email)}`,
        payload.reviewer_notes
          ? `📝 <i>${esc(payload.reviewer_notes)}</i>`
          : '',
        `🆔 <code>${payload.submission_id.slice(0, 8)}…</code>`,
        `🕐 ${timestamp()}`,
      ].filter(Boolean).join('\n')

    case 'subscription_expired':
      return [
        `⏰ <b>Subscription Expired</b>`,
        ``,
        `📋 Plan: ${esc(payload.plan)}`,
        `👤 ${esc(payload.owner_name)}`,
        `📧 ${esc(payload.owner_email)}`,
        `📅 Expired: ${esc(payload.expired_at)}`,
        `🕐 ${timestamp()}`,
      ].join('\n')

    case 'personal_created':
      return [
        `👤 <b>Personal Workspace Provisioned</b>`,
        ``,
        `📧 ${esc(payload.owner_email)}`,
        `👤 ${esc(payload.owner_name)}`,
        `🕐 ${timestamp()}`,
      ].join('\n')

    default:
      return `ℹ️ <b>MELA Event</b>\n\n${JSON.stringify(payload, null, 2).slice(0, 500)}`
  }
}

// ── CORS ─────────────────────────────────────────────────────────────────────

function corsHeaders(origin: string) {
  return {
    'Access-Control-Allow-Origin':  origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

// ── Main handler ──────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') ?? '*'

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    })
  }

  // Authenticate the caller using the shared webhook secret
  const callerSecret = req.headers.get('x-webhook-secret') ?? ''
  if (WEBHOOK_SECRET && callerSecret !== WEBHOOK_SECRET) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    })
  }

  try {
    const payload = await req.json() as EventPayload

    if (!payload?.event) {
      return new Response(JSON.stringify({ error: 'Missing event field' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
      })
    }

    const message = buildMessage(payload)
    await sendTelegram(message)

    return new Response(JSON.stringify({ ok: true, event: payload.event }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    })

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error'
    console.error('[telegram-notify] Error:', message)
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    })
  }
})
