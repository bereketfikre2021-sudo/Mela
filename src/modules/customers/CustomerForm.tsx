import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Phone } from 'lucide-react'

import { Button } from '../../design-system/Button'
import { Input } from '../../design-system/Input'
import { hasContactsPicker, pickContact } from '../../lib/contactsApi'
import type { Customer, CustomerInput } from './types'

interface CustomerFormProps {
  mode: 'add' | 'edit'
  initial?: Customer
  onSubmit: (input: CustomerInput) => Promise<void>
  onCancel: () => void
  submitting: boolean
}

export function CustomerForm({ mode, initial, onSubmit, onCancel, submitting }: CustomerFormProps) {
  const { t } = useTranslation()

  const [name,    setName]    = useState(initial?.name    ?? '')
  const [phone,   setPhone]   = useState(initial?.phone   ?? '')
  const [email,   setEmail]   = useState(initial?.email   ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [notes,   setNotes]   = useState(initial?.notes   ?? '')
  const [errors,  setErrors]  = useState<Record<string, string>>({})
  const [importing, setImporting] = useState(false)

  const hasContactsAPI = hasContactsPicker()

  async function importFromContacts() {
    setImporting(true)
    const c = await pickContact()
    if (c) {
      if (c.name?.[0])  setName(c.name[0])
      if (c.tel?.[0])   setPhone(c.tel[0].replace(/\s+/g, ''))
      if (c.email?.[0]) setEmail(c.email[0])
    }
    setImporting(false)
  }

  function validate(field: string, value: string): string {
    if (field === 'name') return value.trim().length === 0 ? t('validation.required') : ''
    return ''
  }

  function blur(field: string, value: string) {
    setErrors(prev => ({ ...prev, [field]: validate(field, value) }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const next = { name: validate('name', name) }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return
    await onSubmit({
      name:    name.trim(),
      phone:   phone.trim()   || null,
      email:   email.trim()   || null,
      address: address.trim() || null,
      notes:   notes.trim()   || null,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {/* Import from phone contacts — only on mobile browsers that support it */}
      {hasContactsAPI && (
        <button
          type="button"
          onClick={() => void importFromContacts()}
          disabled={importing}
          className="flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary-soft px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary hover:text-white disabled:opacity-50"
        >
          <Phone className="h-4 w-4" />
          {importing
            ? t('contacts.importing', 'Importing…')
            : t('contacts.importFromPhone', 'Import from phone contacts')}
        </button>
      )}
      <Input
        label={t('contacts.form.name')}
        value={name}
        onChange={e => setName(e.target.value)}
        onBlur={e => blur('name', e.target.value)}
        error={errors.name}
        autoComplete="off"
        maxLength={200}
        autoFocus
      />
      <Input
        label={t('contacts.form.phone')}
        helperText={t('contacts.form.phoneHelper')}
        value={phone}
        onChange={e => setPhone(e.target.value)}
        inputMode="tel"
        autoComplete="tel"
        maxLength={30}
      />
      <Input
        label={t('contacts.form.email')}
        type="email"
        value={email}
        onChange={e => setEmail(e.target.value)}
        autoComplete="email"
        maxLength={200}
      />
      <Input
        label={t('contacts.form.address')}
        value={address}
        onChange={e => setAddress(e.target.value)}
        autoComplete="off"
        maxLength={500}
      />
      <Input
        label={t('contacts.form.notes')}
        helperText={t('contacts.form.notesHelper')}
        value={notes}
        onChange={e => setNotes(e.target.value)}
        maxLength={1000}
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
          {mode === 'add' ? t('contacts.form.submitAdd') : t('contacts.form.submitEdit')}
        </Button>
      </div>
    </form>
  )
}
