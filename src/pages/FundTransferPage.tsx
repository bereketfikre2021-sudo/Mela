/**
 * FundTransferPage — Transfer money from a business workspace to your personal wallet.
 *
 * Route: /app/transfers
 *
 * MELA records the transfer but cannot verify your actual cash balance.
 * The user confirms availability before submitting.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRightLeft, RefreshCw } from 'lucide-react'

import { Button } from '../design-system/Button'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { Select } from '../design-system/Select'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { StatusBadge } from '../design-system/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../design-system/Table'
import { useAuth } from '../modules/auth/AuthContext'
import { executeFundTransfer, getFundTransfers, reverseFundTransfer } from '../modules/subscriptions/api'
import type { FundTransfer } from '../modules/subscriptions/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function fmtAmount(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function FundTransferPage() {
  const { t } = useTranslation()
  const { user, businesses } = useAuth()
  const { notify } = useNotification()

  // Non-personal businesses the user owns — these are the transfer sources
  const businessOptions = (businesses ?? [])
    .filter(b => b.type !== 'personal')
    .map(b => ({ value: b.id, label: b.name }))

  // Form state
  const [businessId,     setBusinessId]     = useState(businessOptions[0]?.value ?? '')
  const [amount,         setAmount]         = useState('')
  const [note,           setNote]           = useState('')
  const [transferDate,   setTransferDate]   = useState(today())
  const [submitting,     setSubmitting]     = useState(false)
  const [errors,         setErrors]         = useState<Record<string, string>>({})

  // History
  const [transfers,      setTransfers]      = useState<FundTransfer[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError,   setHistoryError]   = useState('')

  // Reversal confirmation dialog
  const [confirmReversal, setConfirmReversal] = useState<FundTransfer | null>(null)
  const [reversing,       setReversing]       = useState(false)

  async function loadHistory() {
    setHistoryLoading(true)
    setHistoryError('')
    const { data, error } = await getFundTransfers(null, 50, 0)
    setHistoryLoading(false)
    if (error) {
      setHistoryError(error.message)
      return
    }
    setTransfers(data ?? [])
  }

  useEffect(() => {
    if (user) void loadHistory()
  }, [user])

  // Keep businessId in sync if businesses load asynchronously
  useEffect(() => {
    if (!businessId && businessOptions.length > 0) {
      setBusinessId(businessOptions[0].value)
    }
  }, [businessOptions.length])

  function validate(): boolean {
    const next: Record<string, string> = {}
    if (!businessId) next.businessId = t('transfers.selectBusiness')
    const amt = parseFloat(amount)
    if (!amount || isNaN(amt) || amt <= 0) next.amount = t('transfers.invalidAmount', 'Enter a valid amount greater than 0.')
    if (!transferDate) next.transferDate = t('transfers.invalidDate', 'Select a transfer date.')
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit() {
    if (!validate()) return
    if (!user) return
    setSubmitting(true)

    const { error } = await executeFundTransfer({
      business_id:    businessId,
      amount:         parseFloat(amount),
      transfer_date:  transferDate,
      note:           note.trim() || null,
    })

    setSubmitting(false)

    if (error) {
      notify({ tone: 'danger', title: t('transfers.failed', 'Transfer failed'), description: error.message })
      return
    }

    notify({ tone: 'success', title: t('transfers.success'), description: t('transfers.successDesc') })
    setAmount('')
    setNote('')
    setTransferDate(today())
    setErrors({})
    void loadHistory()
  }

  async function handleReverse() {
    if (!confirmReversal) return
    setReversing(true)

    const { error } = await reverseFundTransfer(confirmReversal.id)

    setReversing(false)
    setConfirmReversal(null)

    if (error) {
      notify({ tone: 'danger', title: 'Reversal failed', description: error.message })
      return
    }

    notify({ tone: 'success', title: t('transfers.reversed'), description: t('transfers.reverseConfirm') })
    void loadHistory()
  }

  if (!user) return null

  const hasBusinesses = businessOptions.length > 0

  return (
    <div className="py-6 md:py-10">

      {/* ── Page header ──────────────────────────────────────────────── */}
      <div className="mb-8">
        <h1 className="heading text-2xl md:text-3xl">{t('transfers.title')}</h1>
        <p className="mt-1 text-sm text-secondary">
          {t('transfers.subtitle')}
        </p>
      </div>

      {/* ── Disclaimer ───────────────────────────────────────────────── */}
      <div className="mb-8 flex gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3">
        <span className="mt-0.5 text-lg leading-none">⚠️</span>
        <p className="text-sm text-warning-dark">
          {t('transfers.balanceWarning')}
        </p>
      </div>

      {/* ── Transfer form ─────────────────────────────────────────────── */}
      <section aria-labelledby="transfer-form-heading" className="mb-10">
        <div className="rounded-xl border border-border bg-surface p-5 max-w-lg">
          <h2 id="transfer-form-heading" className="mb-5 text-base font-semibold text-text">
            {t('transfers.title')}
          </h2>

          {!hasBusinesses ? (
            <p className="text-sm text-secondary">
              {t('transfers.needBusiness', 'You need at least one business workspace to transfer funds. Add a business first.')}
            </p>
          ) : (
            <div className="space-y-4">
              <Select
                label={t('transfers.selectBusiness')}
                options={businessOptions}
                value={businessId}
                onChange={e => setBusinessId(e.target.value)}
                error={errors.businessId}
              />

              <Input
                label={t('transfers.amount')}
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                error={errors.amount}
                placeholder="0.00"
              />

              <Input
                label={t('transfers.note')}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder={t('transfers.notePlaceholder')}
                maxLength={200}
              />

              <Input
                label={t('transfers.date')}
                type="date"
                value={transferDate}
                onChange={e => setTransferDate(e.target.value)}
                error={errors.transferDate}
              />

              <Button
                size="lg"
                fullWidth
                loading={submitting}
                leadingIcon={<ArrowRightLeft className="h-4 w-4" />}
                onClick={() => void handleSubmit()}
              >
                {t('transfers.confirm')}
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* ── Transfer history ──────────────────────────────────────────── */}
      <section aria-labelledby="history-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="history-heading" className="text-lg font-semibold text-text">
            {t('transfers.history')}
          </h2>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-secondary hover:bg-background hover:text-text transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('common.refresh', 'Refresh')}
          </button>
        </div>

        {historyLoading ? (
          <div className="space-y-px rounded-lg border border-border overflow-hidden">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-none" />
            ))}
          </div>
        ) : historyError ? (
          <EmptyState
            icon={ArrowRightLeft}
            title={t('transfers.loadError', 'Could not load transfers')}
            description={historyError}
          />
        ) : transfers.length === 0 ? (
          <EmptyState
            icon={ArrowRightLeft}
            title={t('transfers.historyEmpty')}
            description={t('transfers.historyEmptyDesc', 'Transfers from your business workspaces to your personal wallet will appear here.')}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('transfers.col.date')}</TableHead>
                  <TableHead>{t('transfers.col.from')}</TableHead>
                  <TableHead className="text-right">{t('transfers.col.amount')}</TableHead>
                  <TableHead>{t('transfers.col.status')}</TableHead>
                  <TableHead>{t('transfers.col.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transfers.map(tr => (
                  <TableRow key={tr.id}>
                    <TableCell className="whitespace-nowrap text-secondary">
                      {fmtDate(tr.transfer_date)}
                    </TableCell>
                    <TableCell className="font-medium">
                      {tr.business_name}
                      {tr.note && (
                        <p className="text-xs text-secondary">{tr.note}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-figures">
                      {fmtAmount(tr.amount)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={tr.status === 'completed' ? 'success' : 'neutral'} dot>
                        {tr.status === 'completed' ? t('transfers.completed') : t('transfers.reversed')}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      {tr.status === 'completed' ? (
                        <button
                          type="button"
                          onClick={() => setConfirmReversal(tr)}
                          className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-secondary hover:border-danger hover:text-danger transition-colors"
                        >
                          {t('transfers.reverse')}
                        </button>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* ── Reversal confirmation dialog ──────────────────────────────── */}
      {confirmReversal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-xl">
            <h3 className="text-base font-semibold text-text">{t('transfers.reverseTitle')}</h3>
            <p className="mt-2 text-sm text-secondary">
              {t('transfers.reverseConfirm')}
            </p>
            <div className="mt-4 rounded-lg border border-border bg-background px-4 py-3 text-sm">
              <div className="flex justify-between">
                <span className="text-secondary">{t('transfers.col.from')}</span>
                <span className="font-medium text-text">{confirmReversal.business_name}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-secondary">{t('transfers.col.amount')}</span>
                <span className="font-bold text-figures">{fmtAmount(confirmReversal.amount)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-secondary">{t('transfers.col.date')}</span>
                <span className="text-text">{fmtDate(confirmReversal.transfer_date)}</span>
              </div>
            </div>
            <div className="mt-5 flex gap-3">
              <Button
                variant="primary"
                fullWidth
                loading={reversing}
                onClick={() => void handleReverse()}
              >
                {t('transfers.reverse')}
              </Button>
              <Button
                variant="ghost"
                fullWidth
                disabled={reversing}
                onClick={() => setConfirmReversal(null)}
              >
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
