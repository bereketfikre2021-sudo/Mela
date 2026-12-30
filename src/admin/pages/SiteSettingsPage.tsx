import { useEffect, useState } from 'react'
import { Send, LogOut } from 'lucide-react'
import { getSiteSettings, updateSiteSetting } from '../lib/api'
import { adminSupabase as db } from '../lib/adminSupabase'
import { AdminBtn, AdminInput } from '../components/AdminTable'
import { PaymentMethodsPage } from './PaymentMethodsPage'
import { useAdminAuth } from '../lib/AdminAuthContext'
import type { SiteSetting } from '../lib/types'

const GROUPS: { label: string; desc?: string; keys: string[] }[] = [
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
  const { user, signOut } = useAdminAuth()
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

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="mt-1 text-sm text-gray-500">Support contact info and Telegram notification configuration.</p>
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
              Instant alerts sent to your Telegram chat for key MELA events.
            </p>
          </div>
          <span className="shrink-0 mt-0.5 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-green-100 text-green-700">
            ● Active
          </span>
        </div>

        <div className="rounded-lg bg-gray-50 border border-gray-200 px-4 py-3 text-xs text-gray-600">
          Bot token and chat ID are configured via server environment variables (<code>TELEGRAM_BOT_TOKEN</code>, <code>TELEGRAM_CHAT_ID</code>).
          The <b>Webhook URL</b> and <b>Secret</b> below must also be set so the database trigger can call the Edge Function.
        </div>

        {/* Webhook URL + Secret — required for DB trigger to fire */}
        {(['telegram_webhook_url', 'telegram_webhook_secret'] as const).map(key => (
          <div key={key} className="flex items-end gap-2">
            <div className="flex-1">
              <AdminInput
                label={key === 'telegram_webhook_url' ? 'Edge Function URL (required for notifications)' : 'Webhook Secret (must match WEBHOOK_SECRET env var)'}
                value={drafts[key] ?? ''}
                onChange={v => set(key, v)}
                placeholder={key === 'telegram_webhook_url'
                  ? 'https://<project-ref>.supabase.co/functions/v1/telegram-notify'
                  : 'e.g. mela-notify-2026'}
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
            disabled={testing}
            className="flex items-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50 transition-colors"
          >
            <Send className="h-4 w-4" />
            {testing ? 'Sending…' : 'Send test ping'}
          </button>
          {testMsg && (
            <span className={`text-sm font-medium ${testMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>
              {testMsg}
            </span>
          )}
        </div>
      </div>

      {/* ── Payment Methods ──────────────────────────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-semibold text-gray-700">Payment Methods</h2>
        <PaymentMethodsPage />
      </div>

      {/* ── Account ──────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 space-y-3">
        <h2 className="text-sm font-semibold text-gray-700">Account</h2>
        <div className="flex items-center gap-3 rounded-lg bg-gray-50 px-4 py-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
            style={{ backgroundColor: '#123D35' }}>
            {(user?.email ?? 'A').slice(0, 2).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900">{user?.email?.split('@')[0]}</p>
            <p className="truncate text-xs text-gray-400">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-100"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  )
}
