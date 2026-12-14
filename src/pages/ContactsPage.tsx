/**
 * ContactsPage — unified Customers + Suppliers directory.
 *
 * Tabs:
 *   Customers — searchable list, tap to open ledger, add/edit/delete inline
 *   Suppliers — searchable list, tap to open details, add/edit/delete inline
 *
 * From this single page the user can manage all their contacts without
 * navigating to separate pages. Each tab embeds the full functionality
 * of CustomersPage and SuppliersPage respectively.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Pencil, Phone, Plus, ShoppingCart, Trash2, Truck, Users } from 'lucide-react'

import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { useAuth } from '../modules/auth/AuthContext'
import { CustomerForm } from '../modules/customers/CustomerForm'
import { SupplierForm } from '../modules/suppliers/SupplierForm'
import { createCustomer, deleteCustomer, updateCustomer } from '../modules/customers/api'
import { createSupplier, deleteSupplier, updateSupplier } from '../modules/suppliers/api'
import { useCustomers } from '../modules/customers/useCustomers'
import { useSuppliers } from '../modules/suppliers/useSuppliers'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { friendlyError } from '../lib/errorMessage'
import type { Customer, CustomerInput } from '../modules/customers/types'
import type { Supplier, SupplierInput } from '../modules/suppliers/types'

type Tab = 'customers' | 'suppliers'
type DialogMode = 'add' | 'edit' | 'delete' | null

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', { month: 'short', day: 'numeric', year: 'numeric' })
}

// ── Customers tab ─────────────────────────────────────────────────────────────

function CustomersTab() {
  const { t } = useTranslation()
  const { user, activeBusiness } = useAuth()
  const { notify } = useNotification()
  const { canAddCustomer } = useSubscription()
  const { customers, status, errorMessage, reload } = useCustomers()
  const navigate = useNavigate()

  const [search,     setSearch]     = useState('')
  const [mode,       setMode]       = useState<DialogMode>(null)
  const [selected,   setSelected]   = useState<Customer | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const filtered = customers.filter(c => {
    const q = search.trim().toLowerCase()
    return !q || c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q) || (c.email ?? '').toLowerCase().includes(q)
  })

  async function handleAdd(input: CustomerInput) {
    if (!user) return
    setSubmitting(true)
    const { error } = await createCustomer(input, user.id, activeBusiness?.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('contacts.notifications.added') })
    setMode(null)
    await reload()
  }

  async function handleEdit(input: CustomerInput) {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await updateCustomer(selected.id, input, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('contacts.notifications.updated') })
    setMode(null)
    await reload()
  }

  async function handleDelete() {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await deleteCustomer(selected.id, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('contacts.notifications.deleted') })
    setMode(null)
    await reload()
  }

  if (status === 'loading') return <div className="space-y-3 py-4">{[1,2,3,4].map(i => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
  if (status === 'error') return <EmptyState title={t('notification.error.title')} description={errorMessage} />

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input placeholder={t('contacts.search', 'Search customers…')} value={search} onChange={e => setSearch(e.target.value)} className="flex-1" />
        <Button size="sm" leadingIcon={<Plus className="h-4 w-4" />}
          onClick={() => { setSelected(null); setMode('add') }}
          disabled={!canAddCustomer}>
          {t('contacts.addCustomer', 'Add')}
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Users}
          title={search ? t('contacts.noResults', 'No results') : t('contacts.emptyCustomers', 'No customers yet')}
          description={search ? t('contacts.noResultsDesc', 'Try a different search') : t('contacts.emptyCustomersDesc', 'Add your first customer to track sales and payments.')}
          action={!search ? <Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => { setSelected(null); setMode('add') }}>{t('contacts.addCustomer', 'Add customer')}</Button> : undefined}
        />
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {filtered.map(c => (
            <div key={c.id} className="flex items-center gap-3 bg-surface px-4 py-3 hover:bg-background transition-colors">
              {/* Avatar */}
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                {c.name.slice(0, 1).toUpperCase()}
              </div>

              {/* Info — tappable, opens customer ledger */}
              <button type="button" className="min-w-0 flex-1 text-left"
                onClick={() => navigate(`/app/customers`)}>
                <p className="truncate text-sm font-medium text-text">{c.name}</p>
                <div className="flex items-center gap-3 mt-0.5">
                  {c.phone && (
                    <span className="flex items-center gap-1 text-xs text-secondary">
                      <Phone className="h-3 w-3" />{c.phone}
                    </span>
                  )}
                  {c.email && (
                    <span className="truncate text-xs text-muted">{c.email}</span>
                  )}
                </div>
                <p className="text-[10px] text-muted mt-0.5">{t('contacts.since', 'Since {{date}}', { date: fmtDate(c.created_at) })}</p>
              </button>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1">
                <button type="button"
                  onClick={() => navigate(`/app/pos?customer_id=${c.id}&customer_name=${encodeURIComponent(c.name)}`)}
                  title={t('pos.newSaleFor', 'Sell to {{name}}', { name: c.name })}
                  className="rounded-lg p-1.5 text-secondary hover:bg-primary-soft hover:text-primary transition-colors">
                  <ShoppingCart className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => { setSelected(c); setMode('edit') }}
                  className="rounded-lg p-1.5 text-secondary hover:bg-background hover:text-primary transition-colors">
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => { setSelected(c); setMode('delete') }}
                  className="rounded-lg p-1.5 text-secondary hover:bg-danger-soft hover:text-danger transition-colors">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add dialog */}
      <Dialog open={mode === 'add'} onOpenChange={o => { if (!o) setMode(null) }} title={t('contacts.addCustomer', 'Add Customer')} closeLabel={t('common.cancel')}>
        <CustomerForm mode="add" onSubmit={handleAdd} onCancel={() => setMode(null)} submitting={submitting} />
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={mode === 'edit'} onOpenChange={o => { if (!o) setMode(null) }} title={t('contacts.editCustomer', 'Edit Customer')} closeLabel={t('common.cancel')}>
        {selected && <CustomerForm mode="edit" initial={selected} onSubmit={handleEdit} onCancel={() => setMode(null)} submitting={submitting} />}
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={mode === 'delete'} onOpenChange={o => { if (!o) setMode(null) }} title={t('contacts.deleteCustomer', 'Delete Customer')} closeLabel={t('common.cancel')}>
        <p className="mb-4 text-sm text-secondary">{t('contacts.deleteConfirm', { name: selected?.name })}</p>
        <div className="flex gap-3">
          <Button variant="danger" fullWidth loading={submitting} onClick={() => void handleDelete()}>{t('common.delete')}</Button>
          <Button variant="ghost" fullWidth onClick={() => setMode(null)}>{t('common.cancel')}</Button>
        </div>
      </Dialog>
    </div>
  )
}

// ── Suppliers tab ─────────────────────────────────────────────────────────────

function SuppliersTab() {
  const { t } = useTranslation()
  const { user, activeBusiness } = useAuth()
  const { notify } = useNotification()
  const { canAddSupplier } = useSubscription()
  const { suppliers, status, errorMessage, reload } = useSuppliers()

  const [search,     setSearch]     = useState('')
  const [mode,       setMode]       = useState<DialogMode>(null)
  const [selected,   setSelected]   = useState<Supplier | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const filtered = suppliers.filter(s => {
    const q = search.trim().toLowerCase()
    return !q || s.name.toLowerCase().includes(q) || (s.phone ?? '').includes(q)
  })

  async function handleAdd(input: SupplierInput) {
    if (!user) return
    setSubmitting(true)
    const { error } = await createSupplier(input, user.id, activeBusiness?.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('suppliers.notifications.added') })
    setMode(null)
    await reload()
  }

  async function handleEdit(input: SupplierInput) {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await updateSupplier(selected.id, input, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('suppliers.notifications.updated') })
    setMode(null)
    await reload()
  }

  async function handleDelete() {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await deleteSupplier(selected.id, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('suppliers.notifications.deleted') })
    setMode(null)
    await reload()
  }

  if (status === 'loading') return <div className="space-y-3 py-4">{[1,2,3,4].map(i => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
  if (status === 'error') return <EmptyState title={t('notification.error.title')} description={errorMessage} />

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input placeholder={t('contacts.searchSuppliers', 'Search suppliers…')} value={search} onChange={e => setSearch(e.target.value)} className="flex-1" />
        <Button size="sm" leadingIcon={<Plus className="h-4 w-4" />}
          onClick={() => { setSelected(null); setMode('add') }}
          disabled={!canAddSupplier}>
          {t('contacts.addSupplier', 'Add')}
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Truck}
          title={search ? t('contacts.noResults', 'No results') : t('contacts.emptySuppliers', 'No suppliers yet')}
          description={search ? t('contacts.noResultsDesc', 'Try a different search') : t('contacts.emptySuppliersDesc', 'Add suppliers to track purchases and payments.')}
          action={!search ? <Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => { setSelected(null); setMode('add') }}>{t('contacts.addSupplier', 'Add supplier')}</Button> : undefined}
        />
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {filtered.map(s => (
            <div key={s.id} className="flex items-center gap-3 bg-surface px-4 py-3 hover:bg-background transition-colors">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-sm font-bold text-warning">
                {s.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-text">{s.name}</p>
                <div className="flex items-center gap-3 mt-0.5">
                  {s.phone && (
                    <span className="flex items-center gap-1 text-xs text-secondary">
                      <Phone className="h-3 w-3" />{s.phone}
                    </span>
                  )}
                  {s.email && <span className="truncate text-xs text-muted">{s.email}</span>}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" onClick={() => { setSelected(s); setMode('edit') }}
                  className="rounded-lg p-1.5 text-secondary hover:bg-background hover:text-primary transition-colors">
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => { setSelected(s); setMode('delete') }}
                  className="rounded-lg p-1.5 text-secondary hover:bg-danger-soft hover:text-danger transition-colors">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={mode === 'add'} onOpenChange={o => { if (!o) setMode(null) }} title={t('contacts.addSupplier', 'Add Supplier')} closeLabel={t('common.cancel')}>
        <SupplierForm mode="add" onSubmit={handleAdd} onCancel={() => setMode(null)} submitting={submitting} />
      </Dialog>
      <Dialog open={mode === 'edit'} onOpenChange={o => { if (!o) setMode(null) }} title={t('contacts.editSupplier', 'Edit Supplier')} closeLabel={t('common.cancel')}>
        {selected && <SupplierForm mode="edit" initial={selected as unknown as Parameters<typeof SupplierForm>[0]['initial']} onSubmit={handleEdit} onCancel={() => setMode(null)} submitting={submitting} />}
      </Dialog>
      <Dialog open={mode === 'delete'} onOpenChange={o => { if (!o) setMode(null) }} title={t('contacts.deleteSupplier', 'Delete Supplier')} closeLabel={t('common.cancel')}>
        <p className="mb-4 text-sm text-secondary">{t('contacts.deleteConfirm', { name: selected?.name })}</p>
        <div className="flex gap-3">
          <Button variant="danger" fullWidth loading={submitting} onClick={() => void handleDelete()}>{t('common.delete')}</Button>
          <Button variant="ghost" fullWidth onClick={() => setMode(null)}>{t('common.cancel')}</Button>
        </div>
      </Dialog>
    </div>
  )
}

// ── Page shell ────────────────────────────────────────────────────────────────

export function ContactsPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('customers')
  const { customers, reload: reloadCustomers } = useCustomers()
  const { suppliers, reload: reloadSuppliers } = useSuppliers()

  // Reload on mount so counts are fresh
  useEffect(() => { void reloadCustomers(); void reloadSuppliers() }, [])

  const tabs = [
    { id: 'customers' as Tab, label: t('nav.customers', 'Customers'), icon: Users,    count: customers.length },
    { id: 'suppliers' as Tab, label: t('nav.suppliers', 'Suppliers'), icon: Truck,    count: suppliers.length },
  ]

  return (
    <div className="py-6 md:py-10 space-y-5">
      {/* Header */}
      <div>
        <h1 className="heading text-2xl">{t('contacts.title', 'Contacts')}</h1>
        <p className="mt-1 text-sm text-secondary">{t('contacts.subtitle', 'Manage your customers and suppliers in one place.')}</p>
      </div>

      {/* Tab strip */}
      <div className="flex gap-1 rounded-xl border border-border bg-surface p-1">
        {tabs.map(tab_ => (
          <button
            key={tab_.id}
            type="button"
            onClick={() => setTab(tab_.id)}
            className={[
              'flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-all',
              tab === tab_.id
                ? 'bg-primary text-white shadow-sm'
                : 'text-secondary hover:bg-background hover:text-text',
            ].join(' ')}
          >
            <tab_.icon className="h-4 w-4" />
            {tab_.label}
            {tab_.count > 0 && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === tab_.id ? 'bg-white/20 text-white' : 'bg-primary-soft text-primary'}`}>
                {tab_.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'customers' ? <CustomersTab /> : <SuppliersTab />}
    </div>
  )
}
