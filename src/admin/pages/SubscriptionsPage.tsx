import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, Check, Megaphone, Settings, Tag, ToggleLeft, ToggleRight } from 'lucide-react'
import { getSiteSettings, updateSiteSetting } from '../lib/api'
import { AdminBtn, AdminInput, C } from '../components/AdminTable'

const FLAG_KEYS = [
  { key: 'feature_flag_staff', label: 'Staff management', desc: 'Allow businesses to add and manage staff members with PINs and permissions.' },
  { key: 'feature_flag_pos',   label: 'Point of Sale',   desc: 'Show the POS screen in the bottom navigation for all business types.' },
]

function Section({ icon, title, sub, children }: {
  icon: React.ReactNode; title: string; sub?: string; children: React.ReactNode
}) {
  return (
    <div className="rounded-2xl overflow-hidden bg-white"
      style={{ border: `1px solid ${C.border}`, boxShadow: '0 1px 6px rgba(18,61,53,0.06)' }}>
      <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: `1px solid ${C.border}` }}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
          {icon}
        </div>
        <div>
          <h2 className="text-sm font-bold" style={{ color: C.text }}>{title}</h2>
          {sub && <p className="text-xs mt-0.5" style={{ color: C.muted }}>{sub}</p>}
        </div>
      </div>
      <div>{children}</div>
    </div>
  )
}

export function SubscriptionsPage() {
  const navigate = useNavigate()
  const [drafts,  setDrafts]  = useState<Record<string, string>>({})
  const [saving,  setSaving]  = useState<string | null>(null)
  const [msgs,    setMsgs]    = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    getSiteSettings().then(({ data }) => {
      if (data) {
        const map: Record<string, string> = {}
        data.forEach(s => { map[s.key] = s.value })
        setDrafts(map)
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
    setMsgs(prev => ({ ...prev, [key]: error ? `Error: ${error.message}` : 'Saved' }))
    setTimeout(() => setMsgs(prev => { const n = { ...prev }; delete n[key]; return n }), 3000)
  }

  async function toggleFlag(key: string) {
    const next = (drafts[key] !== 'true').toString()
    set(key, next)
    setSaving(key)
    const { error } = await updateSiteSetting(key, next)
    setSaving(null)
    if (!error) setDrafts(prev => ({ ...prev, [key]: next }))
    setMsgs(prev => ({ ...prev, [key]: error ? `Error: ${error.message}` : 'Saved' }))
    setTimeout(() => setMsgs(prev => { const n = { ...prev }; delete n[key]; return n }), 2500)
  }

  if (loading) {
    return (
      <div className="space-y-4 max-w-2xl">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-24 rounded-2xl animate-pulse" style={{ backgroundColor: C.border }} />
        ))}
      </div>
    )
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: C.text }}>Subscriptions</h1>
        <p className="mt-0.5 text-sm" style={{ color: C.muted }}>
          Feature flags, billing plans, and app-wide announcements.
        </p>
      </div>

      {/* ── Billing Plans callout ─────────────────────────────────── */}
      <button
        type="button"
        onClick={() => navigate('/admin/billing')}
        className="flex w-full items-center gap-4 rounded-2xl px-5 py-4 text-left transition-all hover:opacity-90 active:scale-[0.99]"
        style={{
          background: `linear-gradient(135deg, ${C.primary} 0%, ${C.primaryHover} 100%)`,
        }}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'rgba(217,240,228,0.2)' }}>
          <Tag className="h-5 w-5 text-white" />
        </span>
        <div className="flex-1">
          <p className="text-sm font-bold text-white">Manage Billing Plans & Pricing</p>
          <p className="text-xs text-white/70 mt-0.5">
            Standard · Pro · Premium — edit prices across all billing cycles.
          </p>
        </div>
        <ArrowUpRight className="h-4 w-4 shrink-0 text-white/60" />
      </button>

      {/* ── Feature Flags ─────────────────────────────────────────── */}
      <Section
        icon={<ToggleRight className="h-4 w-4" />}
        title="Feature Flags"
        sub="Toggle features on or off for all users instantly."
      >
        <div className="divide-y" style={{ borderColor: C.border }}>
          {FLAG_KEYS.map(({ key, label, desc }) => {
            const enabled = drafts[key] === 'true'
            return (
              <div key={key} className="flex items-center gap-4 px-5 py-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold" style={{ color: C.text }}>{label}</p>
                  <p className="text-xs mt-0.5" style={{ color: C.muted }}>{desc}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {msgs[key] && (
                    <span className="flex items-center gap-1 text-xs font-medium"
                      style={{ color: msgs[key].startsWith('Error') ? C.danger : C.primaryHover }}>
                      {!msgs[key].startsWith('Error') && <Check className="h-3 w-3" />}
                      {msgs[key]}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={saving === key}
                    onClick={() => void toggleFlag(key)}
                    className="transition-all disabled:opacity-50"
                    aria-label={enabled ? `Disable ${label}` : `Enable ${label}`}
                  >
                    {enabled
                      ? <ToggleRight className="h-7 w-7" style={{ color: C.primaryHover }} />
                      : <ToggleLeft className="h-7 w-7" style={{ color: C.muted }} />
                    }
                  </button>
                  <span className="text-xs font-semibold w-14 text-right"
                    style={{ color: enabled ? C.primaryHover : C.muted }}>
                    {enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </Section>

      {/* ── App Announcement ──────────────────────────────────────── */}
      <Section
        icon={<Megaphone className="h-4 w-4" />}
        title="App Announcement"
        sub="Shown as a banner to all logged-in users. Leave blank to hide."
      >
        <div className="px-5 py-4 space-y-3">
          {/* Preview */}
          {drafts['app_announcement'] && (
            <div className="rounded-xl px-4 py-2.5 text-sm font-medium"
              style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
              {drafts['app_announcement']}
            </div>
          )}
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <AdminInput
                value={drafts['app_announcement'] ?? ''}
                onChange={v => set('app_announcement', v)}
                placeholder="e.g. We'll be down for maintenance on Nov 15 at 2 AM EAT"
              />
            </div>
            <div className="flex items-center gap-2 pb-0.5">
              <AdminBtn
                size="sm"
                onClick={() => void saveKey('app_announcement')}
                loading={saving === 'app_announcement'}
              >
                Save
              </AdminBtn>
              {msgs['app_announcement'] && (
                <span className="flex items-center gap-1 text-xs"
                  style={{ color: msgs['app_announcement'].startsWith('Error') ? C.danger : C.primaryHover }}>
                  {!msgs['app_announcement'].startsWith('Error') && <Check className="h-3 w-3" />}
                  {msgs['app_announcement']}
                </span>
              )}
            </div>
          </div>
          {drafts['app_announcement'] && (
            <button type="button"
              onClick={() => { set('app_announcement', ''); void saveKey('app_announcement') }}
              className="text-xs font-medium transition-colors hover:opacity-70"
              style={{ color: C.danger }}>
              Clear announcement
            </button>
          )}
        </div>
      </Section>

      {/* ── Other settings quick links ────────────────────────────── */}
      <Section
        icon={<Settings className="h-4 w-4" />}
        title="Other Settings"
        sub="Quick access to other admin configuration."
      >
        <div className="divide-y" style={{ borderColor: C.border }}>
          {[
            { label: 'Payment Methods',    sub: 'Telebirr, CBE Birr, Bank Transfer details', href: '/admin/payments?tab=methods' },
            { label: 'Activity Log',       sub: 'See all user and system actions',            href: '/admin/activity' },
            { label: 'Staff Accounts',     sub: 'Admin staff with elevated access',           href: '/admin/staff' },
          ].map(item => (
            <button key={item.href} type="button"
              onClick={() => navigate(item.href)}
              className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#F7F7F2]">
              <div>
                <p className="text-sm font-semibold" style={{ color: C.text }}>{item.label}</p>
                <p className="text-xs mt-0.5" style={{ color: C.muted }}>{item.sub}</p>
              </div>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" style={{ color: C.muted }} />
            </button>
          ))}
        </div>
      </Section>
    </div>
  )
}
