/**
 * IncomePage — personal finance income tracker.
 *
 * Single-step add flow:
 *  1. Modal opens straight to amount entry
 *  2. Source chips shown below the amount — tap to select
 *  3. Submit
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Banknote,
  Briefcase,
  Building2,
  Gift,
  Plus,
  Trash2,
  TrendingUp,
  TrendingDown,
  Wallet,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { MoneyInput } from '../design-system/MoneyInput'
import { Input } from '../design-system/Input'
import { useAuth } from '../modules/auth/AuthContext'
import { createIncomeEntry, deleteIncomeEntry } from '../modules/income/api'
import { friendlyError } from '../lib/errorMessage'
import { useIncome } from '../modules/income/useIncome'
import { INCOME_SOURCES, type IncomeEntry, type IncomeSource } from '../modules/income/types'
import type { LucideIcon } from 'lucide-react'

// ── Source metadata ───────────────────────────────────────────────────────────
const SOURCE_META: Record<IncomeSource, { icon: LucideIcon; colour: string }> = {
  salary:            { icon: Briefcase,    colour: 'bg-blue-100 text-blue-700'     },
  freelance:         { icon: Wallet,       colour: 'bg-purple-100 text-purple-700' },
  business:          { icon: Building2,    colour: 'bg-indigo-100 text-indigo-700' },
  rental:            { icon: Banknote,     colour: 'bg-green-100 text-green-700'   },
  investment:        { icon: TrendingUp,   colour: 'bg-teal-100 text-teal-700'     },
  gift:              { icon: Gift,         colour: 'bg-pink-100 text-pink-700'     },
  business_transfer: { icon: Building2,    colour: 'bg-primary-soft text-primary'  },
  other:             { icon: TrendingDown, colour: 'bg-gray-100 text-gray-700'     },
}

function fmtAmount(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

type DialogMode = 'add' | 'delete' | null

export function IncomePage() {
  const { t }                            = useTranslation()
  const navigate                         = useNavigate()
  const { user, activeBusiness }         = useAuth()
  const { notify }                       = useNotification()
  const { entries, status, errorMessage, reload } = useIncome()

  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const [selected,   setSelected]   = useState<IncomeEntry | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Single-step add form
  const [amount,      setAmount]      = useState('')
  const [source,      setSource]      = useState<IncomeSource>('salary')
  const [note,        setNote]        = useState('')
  const [amountError, setAmountError] = useState('')
  const [capturedAt,  setCapturedAt]  = useState<Date>(new Date())

  function openAdd() {
    setCapturedAt(new Date())
    setAmount('')
    setSource('salary')
    setNote('')
    setAmountError('')
    setDialogMode('add')
  }

  function closeDialog() {
    setDialogMode(null)
    setSelected(null)
  }

  async function handleSubmit() {
    const n = parseFloat(amount)
    if (!amount || isNaN(n) || n <= 0) {
      setAmountError(t('expenses.form.errors.invalidAmount'))
      return
    }
    if (!user) return
    setSubmitting(true)
    const { error } = await createIncomeEntry(
      {
        source,
        amount:      parseFloat(n.toFixed(2)),
        note:        note.trim() || null,
        received_at: capturedAt.toISOString(),
      },
      user.id,
      activeBusiness?.id
    )
    setSubmitting(false)
    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('income.notifications.added') })
    closeDialog()
    await reload()
  }

  async function handleDelete() {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await deleteIncomeEntry(selected.id, user.id)
    setSubmitting(false)
    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('income.notifications.deleted') })
    closeDialog()
    await reload()
  }

  const totalIncome = entries.reduce((s, e) => s + e.amount, 0)

  if (status === 'loading') {
    return (
      <div className="py-6 md:py-10 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full rounded-xl" />
        {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="py-4 md:py-8">
        <EmptyState
          icon={TrendingUp}
          title={t('notification.error.title')}
          description={errorMessage ?? t('notification.error.desc')}
          action={<Button variant="secondary" onClick={() => void reload()}>{t('products.retry')}</Button>}
        />
      </div>
    )
  }

  return (
    <>
      <div className="py-4 md:py-8">
        {/* Income / Expense tab strip */}
        <div className="mb-5 flex gap-1 rounded-xl border border-border bg-background p-1">
          <button
            type="button"
            className="flex-1 rounded-lg py-1.5 text-sm font-semibold text-white bg-primary transition-colors"
          >
            {t('nav.income')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/expenses')}
            className="flex-1 rounded-lg py-1.5 text-sm font-semibold text-secondary transition-colors hover:text-text"
          >
            {t('nav.expenses')}
          </button>
        </div>

        {/* Header */}
        <div className="page-header">
          <div>
            <h1 className="heading text-2xl md:text-3xl">{t('income.title')}</h1>
            <p className="mt-1 text-sm text-secondary">
              {entries.length === 0
                ? t('income.subtitle')
                : t('income.totalLabel', { amount: fmtAmount(totalIncome) })}
            </p>
          </div>
          <Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
            {t('income.addIncome')}
          </Button>
        </div>

        {/* Summary card */}
        {entries.length > 0 && (
          <div className="mb-6 rounded-xl border border-border bg-surface p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-secondary">{t('income.totalIncome')}</p>
            <p className="mt-1 text-3xl font-bold text-success">{fmtAmount(totalIncome)}</p>
            <p className="mt-0.5 text-xs text-muted">{t('income.entryCount', { count: entries.length })}</p>
          </div>
        )}

        {entries.length === 0 && (
          <EmptyState
            icon={TrendingUp}
            title={t('income.empty.title')}
            description={t('income.empty.desc')}
            action={
              <Button leadingIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
                {t('income.addIncome')}
              </Button>
            }
          />
        )}

        {entries.length > 0 && (
          <div className="space-y-2">
            {entries.map(entry => {
              const meta = SOURCE_META[entry.source] ?? SOURCE_META['other']
              return (
                <div key={entry.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.colour}`}>
                    <meta.icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{t(`income.sources.${entry.source}`)}</p>
                    <p className="truncate text-xs text-secondary">
                      {entry.note ? entry.note : fmtDateTime(entry.received_at)}
                    </p>
                    {entry.note && (
                      <p className="truncate text-xs text-muted">{fmtDateTime(entry.received_at)}</p>
                    )}
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-success">{fmtAmount(entry.amount)}</p>
                  <button
                    type="button"
                    onClick={() => { setSelected(entry); setDialogMode('delete') }}
                    aria-label={t('income.deleteEntry')}
                    className="ml-1 shrink-0 rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Add dialog — single step ─────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'add'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('income.addIncome')}
        closeLabel={t('common.close')}
      >
        <div className="flex flex-col gap-5">
          {/* Amount — prominent, top of modal */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-text">
              {t('income.amount')}
              <span className="ml-1 text-secondary">ETB</span>
            </label>
            <MoneyInput
              value={amount}
              onChange={v => { setAmount(v); setAmountError('') }}
              placeholder="0.00"
              autoFocus
              className={[
                'h-auto rounded-lg border bg-surface px-3 py-2.5 text-2xl font-semibold text-text',
                'placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30',
                amountError ? 'border-danger' : 'border-border',
              ].join(' ')}
            />
            {amountError && <p className="mt-1 text-xs text-danger">{amountError}</p>}
          </div>

          {/* Note */}
          <Input
            label={`${t('expenses.quick.note')} (${t('common.optional', 'optional')})`}
            value={note}
            onChange={e => setNote(e.target.value)}
            maxLength={200}
            placeholder={t('income.notePlaceholder')}
          />

          {/* Source chips — horizontal scroll */}
          <div>
            <p className="mb-2 text-sm font-medium text-text">{t('income.pickSource')}</p>
            <div className="flex flex-wrap gap-2">
              {INCOME_SOURCES.map(s => {
                const meta = SOURCE_META[s]
                const Icon = meta.icon
                const active = source === s
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSource(s)}
                    className={[
                      'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
                      active
                        ? 'border-primary bg-primary text-white shadow-sm'
                        : 'border-border bg-background text-secondary hover:border-primary/50 hover:text-text',
                    ].join(' ')}
                  >
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full ${active ? 'bg-white/20' : meta.colour}`}>
                      <Icon className="h-3 w-3" aria-hidden="true" />
                    </span>
                    {t(`income.sources.${s}`)}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Submit */}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={closeDialog} disabled={submitting} fullWidth>
              {t('common.cancel')}
            </Button>
            <Button loading={submitting} onClick={() => void handleSubmit()} fullWidth>
              {t('income.addIncome')}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* ── Delete dialog ────────────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'delete' && selected !== null}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('income.delete.title')}
        description={t('income.delete.desc', {
          source: selected ? t(`income.sources.${selected.source}`) : '',
          amount: selected ? fmtAmount(selected.amount) : '',
        })}
        closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={submitting}>{t('common.cancel')}</Button>
            <Button variant="danger" loading={submitting} onClick={() => void handleDelete()}>{t('common.delete')}</Button>
          </>
        }
      />
    </>
  )
}
