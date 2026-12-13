/**
 * /api/notify-debug — temporary diagnostic endpoint.
 * Shows which env vars are set and whether the email lookup works.
 * DELETE THIS FILE after debugging is complete.
 */

const NOTIFY_SECRET         = process.env.NOTIFY_SECRET
const SUPABASE_URL          = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const secret = req.headers['x-notify-secret']
  if (NOTIFY_SECRET && secret !== NOTIFY_SECRET) return res.status(401).json({ error: 'Unauthorized' })

  const { owner_id } = req.body ?? {}

  const envCheck = {
    SUPABASE_URL_set:          !!SUPABASE_URL,
    SUPABASE_URL_value:        SUPABASE_URL ? SUPABASE_URL.slice(0, 40) + '…' : null,
    SERVICE_ROLE_set:          !!SUPABASE_SERVICE_ROLE,
    SERVICE_ROLE_prefix:       SUPABASE_SERVICE_ROLE ? SUPABASE_SERVICE_ROLE.slice(0, 20) + '…' : null,
    TELEGRAM_BOT_TOKEN_set:    !!process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID_set:      !!process.env.TELEGRAM_CHAT_ID,
  }

  let emailResult = null
  if (owner_id && SUPABASE_URL && SUPABASE_SERVICE_ROLE) {
    try {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${owner_id}`, {
        headers: {
          apikey:        SUPABASE_SERVICE_ROLE,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE}`,
        },
      })
      const body = await r.json()
      emailResult = { status: r.status, email: body.email ?? null, error: body.error ?? null }
    } catch (e) {
      emailResult = { error: e.message }
    }
  }

  return res.status(200).json({ envCheck, emailResult })
}
