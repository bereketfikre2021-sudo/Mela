import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { getSiteSettings, updateSiteSetting } from '../lib/api'
import { adminSupabase as db } from '../lib/adminSupabase'
import { AdminBtn, AdminInput } from '../components/AdminTable'
import type { SiteSetting } from '../lib/types'

const GROUPS: { label: string; desc?: string; keys: string[] }[] = [
  {
    label: 'Pricing (ETB)',
    keys: ['plan_premium_monthly_etb', 'plan_premium_yearly_etb'],
  },
  {
    label: 'Feature Flags',
    keys: ['feature_flag_staff', 'feature_flag_pos'],
  },
  {
    label: 'App Announcement',
    desc: 'Optional banner shown to all logged-in users. Leave blank to hide.',
    keys: ['app_announcement'],
  },
  {
    label: 'Support Contact',
    desc: 'Shown on the Contact page and in the footer. Update anytime.',
    keys: ['support_telegram', 'support_phone', 'support_email'],
  },
]

const TELEGRAM_TOGGLE_KEYS = [
  { key: 'telegram_notify_signup',   label: 'New sign-ups'               },
  { key: 'telegram_notify_business', label: 'New business workspaces'    },
  { key: 'telegram_notify_payment',  label: 'Payment submissions & reviews' },
  { key: 'telegram_notify_expired',  label: 'Subscription expirations'   },
]

function friendlyLabel(key: string) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

export function SiteSettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [drafts,   setDrafts]   = useState<Record<string, string>>({})
  const [saving,   setSaving]   = useState<string | null>(null)
  const [msgs,     setMsgs]     = useState<Record<string, string>>({})
  const [loading,  setLoading]  = useState(true)
  const [testing,  setTesting]  = useState(false)
  const [testMsg,  setTestMsg]  = useState('')

  useEffect(() => {
    setLoading(true)
    getSiteSettings().then(({ data }) => {
      if (data) {
        const map: Record<string, string> = {}
        data.forEach((s: SiteSetting) => { map[s.key] = s.value })
        setSettings(map)
        setDrafts({ ...map })
      }
      setLoading(false)
    })
  }, [])

  function set(key: string, value: string) {
    setDrafts(prev => ({ ...prev, [key]: value }))
  }

  async function saveKey(key: string) {
    setSaving(key)
    const { error } = await updateSiteSetting(key, drafts[key] ?? '')
    setSaving(null)
    setMsgs(prev => ({ ...prev, [key]: error ? `Error: ${error.message}` : '✓ Saved' }))
    if (!error) setSettings(prev => ({ ...prev, [key]: drafts[key] }))
    setTimeout(() => setMsgs(prev => { const n = { ...prev }; delete n[key]; return n }), 3000)
  }

  async function toggleFlag(key: string) {
    const next = (drafts[key] !== 'true').toString()
    set(key, next)
    setSaving(key)
    const { error } = await updateSiteSetting(key, next)
    setSaving(null)
    if (!error) setSettings(prev => ({ ...prev, [key]: next }))
    setMsgs(prev => ({ ...prev, [key]: error ? `Error: ${error.message}` : '✓ Saved' }))
    setTimeout(() => setMsgs(prev => { const n = { ...prev }; delete n[key]; return n }), 2500)
  }

  async function sendTestPing() {
    if (!db) { setTestMsg('Admin client not available.'); return }
    setTesting(true); setTestMsg('')
    const { data, error } = await db.rpc('admin_send_telegram_test')
    setTesting(false)
    setTestMsg(error ? `Error: ${error.message}` : (data as string) ?? '✓ Test sent — check your Telegram.')
    setTimeout(() => setTestMsg(''), 6000)
  }

  if (loading) return <div className="py-8 text-center text-sm text-gray-400">Loading…</div>

  const telegramConfigured =
    settings.telegram_webhook_url?.trim() !== '' &&
    settings.telegram_webhook_url != null

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Site Settings</h1>
        <p className="mt-1 text-sm text-gray-500">Configure payment accounts, pricing and feature flags.</p>
      </div>

      {/* ── Standard setting groups ─────────────────────────────────────── */}
      {GROUPS.map(group => (
        <div key={group.label} className="rounded-xl border border-gray-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-700">{group.label}</h2>
            {group.desc && <p className="mt-0.5 text-xs text-gray-400">{group.desc}</p>}
          </div>
          {group.keys.map(key => (
            <div key={key} className="flex items-end gap-2">
              <div className="flex-1">
                <AdminInput
                  label={friendlyLabel(key)}
                  value={drafts[key] ?? ''}
                  onChange={v => set(key, v)}
                  placeholder={settings[key] || 'Not set'}
                />
              </div>
              <div className="flex items-center gap-2 pb-0.5">
                <AdminBtn size="sm" onClick={() => void saveKey(key)} disabled={saving === key}>
                  {saving === key ? '…' : 'Save'}
                </AdminBtn>
                {msgs[key] && (
                  <span className={`text-xs whitespace-nowrap ${msgs[key].startsWith('Error') ? 'text-red-500' : 'text-emerald-600'}`}>
                    {msgs[key]}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}

      {/* ── Telegram Notifications ──────────────────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-700">Telegram Notifications</h2>
            <p className="mt-0.5 text-xs text-gray-400">
              Receive instant alerts in your Telegram chat for key MELA events.
            </p>
          </div>
          <span className={`shrink-0 mt-0.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${telegramConfigured ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
            {telegramConfigured ? '● Active' : '○ Not configured'}
          </span>
        </div>

        {/* Setup instructions */}
        {!telegramConfigured && (
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800 space-y-1.5">
            <p className="font-semibold">Setup — 3 steps:</p>
            <ol className="list-decimal list-inside space-y-1 text-blue-700">
              <li>Message <strong>@BotFather</strong> on Telegram → <code>/newbot</code> → copy the token.</li>
              <li>Add your bot to your admin group/channel, then get the Chat ID by messaging
                {' '}<strong>@userinfobot</strong> or using the Telegram API
                {' '}<code>getUpdates</code> endpoint.</li>
              <li>Deploy the Edge Function:
                {' '}<code>supabase functions deploy telegram-notify</code>,
                then set secrets in <strong>Supabase Dashboard → Edge Functions → telegram-notify → Secrets</strong>:
                {' '}<code>TELEGRAM_BOT_TOKEN</code>, <code>TELEGRAM_CHAT_ID</code>, <code>WEBHOOK_SECRET</code>.</li>
            </ol>
          </div>
        )}

        {/* Webhook URL */}
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <AdminInput
              label="Webhook URL (Edge Function URL)"
              value={drafts['telegram_webhook_url'] ?? ''}
              onChange={v => set('telegram_webhook_url', v)}
              placeholder="https://<project-ref>.supabase.co/functions/v1/telegram-notify"
            />
          </div>
          <div className="flex items-center gap-2 pb-0.5">
            <AdminBtn size="sm" onClick={() => void saveKey('telegram_webhook_url')} disabled={saving === 'telegram_webhook_url'}>
              {saving === 'telegram_webhook_url' ? '…' : 'Save'}
            </AdminBtn>
            {msgs['telegram_webhook_url'] && (
              <span className={`text-xs ${msgs['telegram_webhook_url'].startsWith('Error') ? 'text-red-500' : 'text-emerald-600'}`}>
                {msgs['telegram_webhook_url']}
              </span>
            )}
          </div>
        </div>

        {/* Webhook Secret */}
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <AdminInput
              label="Webhook Secret (must match WEBHOOK_SECRET env var)"
              value={drafts['telegram_webhook_secret'] ?? ''}
              onChange={v => set('telegram_webhook_secret', v)}
              placeholder="e.g. a-long-random-secret"
            />
          </div>
          <div className="flex items-center gap-2 pb-0.5">
            <AdminBtn size="sm" onClick={() => void saveKey('telegram_webhook_secret')} disabled={saving === 'telegram_webhook_secret'}>
              {saving === 'telegram_webhook_secret' ? '…' : 'Save'}
            </AdminBtn>
            {msgs['telegram_webhook_secret'] && (
              <span className={`text-xs ${msgs['telegram_webhook_secret'].startsWith('Error') ? 'text-red-500' : 'text-emerald-600'}`}>
                {msgs['telegram_webhook_secret']}
              </span>
            )}
          </div>
        </div>

        {/* Event toggles */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Notify me when…</p>
          <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
            {TELEGRAM_TOGGLE_KEYS.map(({ key, label }) => {
              const enabled = (drafts[key] ?? settings[key] ?? 'true') === 'true'
              return (
                <div key={key} className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-gray-700">{label}</span>
                  <div className="flex items-center gap-2">
                    {msgs[key] && (
                      <span className={`text-xs ${msgs[key].startsWith('Error') ? 'text-red-500' : 'text-green-600'}`}>
                        {msgs[key]}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={saving === key}
                      onClick={() => void toggleFlag(key)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 disabled:opacity-50 ${enabled ? 'bg-green-600' : 'bg-gray-200'}`}
                      role="switch"
                      aria-checked={enabled}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${enabled ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Test ping */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => void sendTestPing()}
            disabled={testing || !telegramConfigured}
            className="flex items-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50 transition-colors"
          >
            <Send className="h-4 w-4" />
            {testing ? 'Sending…' : 'Send test ping'}
          </button>
          {!telegramConfigured && (
            <span className="text-xs text-gray-400">Configure the webhook URL first.</span>
          )}
          {testMsg && (
            <span className={`text-sm font-medium ${testMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>
              {testMsg}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
