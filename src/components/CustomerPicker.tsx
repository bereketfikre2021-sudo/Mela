/**
 * CustomerPicker — searchable customer selector for the POS checkout.
 *
 * Features:
 * - Type to search existing customers by name or phone
 * - Shows matching results as a dropdown list
 * - "Create new" option when no match found
 * - Inline quick-create form (name + phone) without leaving the page
 * - Shows selected customer as a chip with a clear button
 */
import { useEffect, useRef, useState } from 'react'
import { Check, Search, UserPlus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../design-system/Button'
import { Input } from '../design-system/Input'
import { createCustomer } from '../modules/customers/api'
import { useAuth } from '../modules/auth/AuthContext'
import { useNotification } from '../design-system/Notification'
import type { Customer } from '../modules/customers/types'

interface CustomerPickerProps {
  customers: Customer[]
  selectedId: string | null
  onSelect: (customerId: string | null, customerName: string | null) => void
  onCustomerCreated?: (customer: Customer) => void
  label?: string
  optional?: boolean
}

export function CustomerPicker({
  customers,
  selectedId,
  onSelect,
  onCustomerCreated,
  label,
  optional = true,
}: CustomerPickerProps) {
  const { t } = useTranslation()
  const { user, activeBusiness } = useAuth()
  const { notify } = useNotification()

  const [query,       setQuery]       = useState('')
  const [open,        setOpen]        = useState(false)
  const [creating,    setCreating]    = useState(false)
  const [newName,     setNewName]     = useState('')
  const [newPhone,    setNewPhone]    = useState('')
  const [submitting,  setSubmitting]  = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef     = useRef<HTMLInputElement>(null)

  const selected = customers.find(c => c.id === selectedId) ?? null

  // Close on outside click
  useEffect(() => {
    if (!open) return
    function handler(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setCreating(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const filtered = customers.filter(c => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q)
  }).slice(0, 8)

  function handleSelect(c: Customer) {
    onSelect(c.id, c.name)
    setQuery('')
    setOpen(false)
  }

  function handleClear() {
    onSelect(null, null)
    setQuery('')
  }

  async function handleCreate() {
    if (!user || !newName.trim()) return
    setSubmitting(true)
    const { data, error } = await createCustomer(
      { name: newName.trim(), phone: newPhone.trim() || null, email: null, address: null, notes: null },
      user.id,
      activeBusiness?.id
    )
    setSubmitting(false)
    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: error.message })
      return
    }
    if (data) {
      onSelect(data.id, data.name)
      onCustomerCreated?.(data)
      notify({ tone: 'success', title: t('contacts.notifications.added', 'Customer added') })
    }
    setCreating(false)
    setNewName('')
    setNewPhone('')
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label className="mb-1.5 block text-sm font-medium text-text">
          {label}
          {optional && <span className="ml-1 text-xs font-normal text-muted">({t('common.optional')})</span>}
        </label>
      )}

      {/* Selected chip OR search input */}
      {selected ? (
        <div className="flex items-center gap-2 rounded-xl border border-primary/40 bg-primary-soft px-3 py-2">
          <Check className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-primary">{selected.name}</p>
            {selected.phone && (
              <p className="truncate text-xs text-muted">{selected.phone}</p>
            )}
          </div>
          <button type="button" onClick={handleClear}
            className="shrink-0 rounded p-0.5 text-primary/60 hover:text-danger transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div
          className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 cursor-text"
          onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 50) }}
        >
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => { setQuery(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder={t('pos.customerPlaceholder', 'Search or type customer name…')}
            className="flex-1 bg-transparent text-sm text-text placeholder:text-muted outline-none"
          />
          {query && (
            <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus() }}
              className="shrink-0 text-muted hover:text-text">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Dropdown */}
      {open && !selected && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface shadow-lg">
          {/* Existing customers */}
          {filtered.length > 0 && (
            <div className="py-1">
              {filtered.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelect(c)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-background"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                    {c.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{c.name}</p>
                    {c.phone && <p className="truncate text-xs text-muted">{c.phone}</p>}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* No results */}
          {filtered.length === 0 && query && !creating && (
            <p className="px-4 py-3 text-sm text-muted">
              {t('contacts.noResults', 'No customers found')}
            </p>
          )}

          {/* Quick-create inline form */}
          {creating ? (
            <div className="border-t border-border p-3 space-y-2">
              <p className="text-xs font-semibold text-text">{t('contacts.quickAdd', 'Quick add customer')}</p>
              <Input
                label={t('contacts.form.name')}
                value={newName}
                onChange={e => setNewName(e.target.value)}
                autoFocus
                maxLength={200}
                placeholder={query || t('contacts.form.name')}
              />
              <Input
                label={t('contacts.form.phone')}
                value={newPhone}
                onChange={e => setNewPhone(e.target.value)}
                inputMode="tel"
                maxLength={30}
              />
              <div className="flex gap-2">
                <Button size="sm" fullWidth loading={submitting}
                  onClick={() => void handleCreate()}
                  disabled={!newName.trim()}>
                  {t('contacts.form.submitAdd', 'Add')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setCreating(false); setNewName(''); setNewPhone('') }}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            /* Create new button */
            <button
              type="button"
              onClick={() => { setCreating(true); setNewName(query) }}
              className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-left text-sm font-medium text-primary transition-colors hover:bg-primary-soft/50"
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              {query
                ? t('contacts.quickCreate', 'Add "{{name}}" as new customer', { name: query })
                : t('contacts.addNew', 'Add new customer')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
