/**
 * GoalsPage — personal goals tracker.
 * Create goals with a numeric or financial target, manually update progress,
 * and mark complete. Financial goals show a note about linking to income data.
 * Personal users only.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Pencil, Plus, Target, Trash2 } from 'lucide-react'

import { Button }          from '../../design-system/Button'
import { Dialog }          from '../../design-system/Dialog'
import { EmptyState }      from '../../design-system/EmptyState'
import { Input }           from '../../design-system/Input'
import { MoneyInput }      from '../../design-system/MoneyInput'
import { Skeleton }        from '../../design-system/LoadingState'
import { useNotification } from '../../design-system/Notification'
import { Select }          from '../../design-system/Select'
import { useAuth }         from '../../modules/auth/AuthContext'
import { goalAdd, goalDelete, goalsGetAll, goalUpdate } from '../../modules/personal/db'
import type { Goal, GoalInput, GoalKind } from '../../modules/personal/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(current: number, target: number): number {
  if (target <= 0) return 0
  return Math.min(100, Math.round((current / target) * 100))
}

function fmtValue(value: number, unit: string): string {
  if (unit === 'ETB') {
    return `ETB ${value.toLocaleString('en-ET', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
  }
  return `${value.toLocaleString('en-ET', { maximumFractionDigits: 2 })} ${unit}`
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return new Date(Number(y), Number(m)-1, Number(d))
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

const EMPTY_GOAL_INPUT: GoalInput = {
  title:        '',
  notes:        null,
  kind:         'numeric',
  target_value: 0,
  unit:         '',
  target_date:  null,
  reminder_at:  null,
}

type DialogMode = 'add' | 'edit' | 'progress' | 'delete' | null

// ── Page ──────────────────────────────────────────────────────────────────────

export function GoalsPage() {
  const { t }      = useTranslation()
  const { user }   = useAuth()
  const { notify } = useNotification()

  const [goals,      setGoals]      = useState<Goal[]>([])
  const [loading,    setLoading]    = useState(true)
  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const [editing,    setEditing]    = useState<Goal | null>(null)
  const [form,       setForm]       = useState<GoalInput>(EMPTY_GOAL_INPUT)
  const [progress,   setProgress]   = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errors,     setErrors]     = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    const all = await goalsGetAll(user.id)
    all.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1
      if (a.target_date && b.target_date) return a.target_date.localeCompare(b.target_date)
      if (a.target_date) return -1
      if (b.target_date) return 1
      return a.created_at.localeCompare(b.created_at)
    })
    setGoals(all)
    setLoading(false)
  }, [user])

  useEffect(() => { void load() }, [load])

  function openAdd() {
    setForm(EMPTY_GOAL_INPUT)
    setErrors({})
    setEditing(null)
    setDialogMode('add')
  }

  function openEdit(goal: Goal) {
    setForm({
      title:        goal.title,
      notes:        goal.notes,
      kind:         goal.kind,
      target_value: goal.target_value,
      unit:         goal.unit,
      target_date:  goal.target_date,
      reminder_at:  goal.reminder_at,
    })
    setErrors({})
    setEditing(goal)
    setDialogMode('edit')
  }

  function openProgress(goal: Goal) {
    setEditing(goal)
    setProgress(String(goal.current_value))
    setDialogMode('progress')
  }

  function openDelete(goal: Goal) {
    setEditing(goal)
    setDialogMode('delete')
  }

  function closeDialog() {
    setDialogMode(null)
    setEditing(null)
    setErrors({})
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!form.title.trim()) e.title = t('validation.required')
    const tv = Number(form.target_value)
    if (isNaN(tv) || tv <= 0) e.target = t('personal.goals.form.targetError')
    if (!form.unit.trim()) e.unit = t('validation.required')
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function handleSave() {
    if (!user || !validate()) return
    setSubmitting(true)
    if (dialogMode === 'add') {
      await goalAdd(user.id, { ...form, title: form.title.trim(), unit: form.unit.trim() })
      notify({ tone: 'success', title: t('personal.goals.added') })
    } else if (dialogMode === 'edit' && editing) {
      await goalUpdate({
        ...editing,
        title:        form.title.trim(),
        notes:        form.notes,
        kind:         form.kind,
        target_value: Number(form.target_value),
        unit:         form.unit.trim(),
        target_date:  form.target_date,
        reminder_at:  form.reminder_at,
      })
      notify({ tone: 'success', title: t('personal.goals.updated') })
    }
    setSubmitting(false)
    closeDialog()
    await load()
  }

  async function handleProgressUpdate() {
    if (!editing) return
    const val = parseFloat(progress)
    if (isNaN(val) || val < 0) return
    setSubmitting(true)
    const isComplete = val >= editing.target_value
    await goalUpdate({
      ...editing,
      current_value: val,
      completed:    isComplete,
      completed_at: isComplete ? new Date().toISOString() : null,
    })
    setSubmitting(false)
    if (isComplete) notify({ tone: 'success', title: t('personal.goals.completedNotif', { title: editing.title }) })
    else notify({ tone: 'success', title: t('personal.goals.progressUpdated') })
    closeDialog()
    await load()
  }

  async function handleDelete() {
    if (!editing) return
    setSubmitting(true)
    await goalDelete(editing.id)
    setSubmitting(false)
    notify({ tone: 'success', title: t('personal.goals.deleted') })
    closeDialog()
    await load()
  }

  const kindOptions = [
    { value: 'numeric',   label: t('personal.goals.kind.numeric')   },
    { value: 'financial', label: t('personal.goals.kind.financial') },
  ]

  if (loading) return (
    <div className="py-6 space-y-3">
      <Skeleton className="h-8 w-40" />
      {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
    </div>
  )

  return (
    <>
      <div className="py-4 md:py-8 space-y-5">

        {/* Header */}
        <div className="page-header">
          <h1 className="heading text-2xl">{t('personal.goals.title')}</h1>
          <Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
            {t('personal.goals.add')}
          </Button>
        </div>

        {goals.length === 0 ? (
          <EmptyState
            icon={Target}
            title={t('personal.goals.empty.title')}
            description={t('personal.goals.empty.desc')}
            action={<Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>{t('personal.goals.add')}</Button>}
          />
        ) : (
          <div className="space-y-3">
            {goals.map(goal => (
              <GoalCard
                key={goal.id}
                goal={goal}
                onEdit={() => openEdit(goal)}
                onProgress={() => openProgress(goal)}
                onDelete={() => openDelete(goal)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Add / Edit dialog ──────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'add' || dialogMode === 'edit'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={dialogMode === 'add' ? t('personal.goals.add') : t('personal.goals.edit')}
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={submitting}>{t('common.cancel')}</Button>
            <Button loading={submitting} onClick={() => void handleSave()}>{t('common.save')}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label={t('personal.goals.form.title')}
            value={form.title}
            onChange={e => { setForm(f => ({ ...f, title: e.target.value })); setErrors(e => ({ ...e, title: '' })) }}
            error={errors.title}
            autoComplete="off"
            maxLength={200}
          />
          <Select
            label={t('personal.goals.form.kind')}
            options={kindOptions}
            value={form.kind}
            onChange={e => {
              const kind = e.target.value as GoalKind
              setForm(f => ({ ...f, kind, unit: kind === 'financial' ? 'ETB' : f.unit }))
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            {form.kind === 'financial' ? (
              <MoneyInput
                label={t('personal.goals.form.target')}
                value={String(form.target_value || '')}
                onChange={v => { setForm(f => ({ ...f, target_value: Number(v) })); setErrors(e => ({ ...e, target: '' })) }}
                error={errors.target}
              />
            ) : (
              <Input
                label={t('personal.goals.form.target')}
                inputMode="decimal"
                value={String(form.target_value || '')}
                onChange={e => { setForm(f => ({ ...f, target_value: Number(e.target.value) })); setErrors(e => ({ ...e, target: '' })) }}
                error={errors.target}
              />
            )}
            <Input
              label={t('personal.goals.form.unit')}
              value={form.unit}
              onChange={e => { setForm(f => ({ ...f, unit: e.target.value })); setErrors(e => ({ ...e, unit: '' })) }}
              error={errors.unit}
              placeholder={form.kind === 'financial' ? 'ETB' : t('personal.goals.form.unitPlaceholder')}
              disabled={form.kind === 'financial'}
            />
          </div>
          <Input
            label={t('personal.goals.form.targetDate')}
            type="date"
            value={form.target_date ?? ''}
            onChange={e => setForm(f => ({ ...f, target_date: e.target.value || null }))}
          />
          <Input
            label={t('personal.goals.form.notes')}
            value={form.notes ?? ''}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value || null }))}
            maxLength={500}
          />
          {form.kind === 'financial' && (
            <p className="text-xs text-secondary rounded-lg bg-background px-3 py-2">
              {t('personal.goals.form.financialHint')}
            </p>
          )}
        </div>
      </Dialog>

      {/* ── Update progress dialog ─────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'progress'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('personal.goals.updateProgress')}
        description={editing ? `${editing.title} · ${fmtValue(editing.current_value, editing.unit)} / ${fmtValue(editing.target_value, editing.unit)}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={submitting}>{t('common.cancel')}</Button>
            <Button loading={submitting} onClick={() => void handleProgressUpdate()}>{t('common.save')}</Button>
          </>
        }
      >
        <div className="space-y-3">
          {editing?.kind === 'financial' ? (
            <MoneyInput
              label={t('personal.goals.form.currentValue', { unit: editing?.unit ?? '' })}
              value={progress}
              onChange={v => setProgress(v)}
            />
          ) : (
            <Input
              label={t('personal.goals.form.currentValue', { unit: editing?.unit ?? '' })}
              inputMode="decimal"
              value={progress}
              onChange={e => setProgress(e.target.value)}
            />
          )}
          {editing && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${pct(parseFloat(progress) || 0, editing.target_value)}%` }}
              />
            </div>
          )}
        </div>
      </Dialog>

      {/* ── Delete dialog ──────────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'delete'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('personal.goals.delete.title')}
        description={t('personal.goals.delete.desc', { title: editing?.title ?? '' })}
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

// ── Goal card ─────────────────────────────────────────────────────────────────

function GoalCard({ goal, onEdit, onProgress, onDelete }: {
  goal: Goal
  onEdit: () => void
  onProgress: () => void
  onDelete: () => void
}) {
  const { t }   = useTranslation()
  const p       = pct(goal.current_value, goal.target_value)
  const overdue = !goal.completed && goal.target_date && goal.target_date < todayISO()

  return (
    <div className={[
      'rounded-xl border px-4 py-3 space-y-2 transition-colors',
      goal.completed ? 'border-border bg-background opacity-70' : 'border-border bg-surface',
    ].join(' ')}>
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {goal.completed && <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />}
            <p className={`text-sm font-semibold leading-snug ${goal.completed ? 'line-through text-muted' : 'text-text'}`}>
              {goal.title}
            </p>
          </div>
          {goal.target_date && (
            <p className={`mt-0.5 text-xs ${overdue ? 'text-danger' : 'text-secondary'}`}>
              {t('personal.goals.targetDate')}: {fmtDate(goal.target_date)}
            </p>
          )}
        </div>
        <div className="flex gap-1 shrink-0">
          {!goal.completed && (
            <button type="button" onClick={onEdit}
              className="rounded p-1.5 text-secondary hover:bg-background hover:text-text"
              aria-label={t('personal.goals.edit')}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onDelete}
            className="rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger"
            aria-label={t('personal.goals.delete.title')}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div>
        <div className="flex justify-between text-xs text-secondary mb-1">
          <span>{fmtValue(goal.current_value, goal.unit)}</span>
          <span>{p}% · {fmtValue(goal.target_value, goal.unit)}</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
          <div
            className={`h-full rounded-full transition-all ${goal.completed ? 'bg-success' : 'bg-primary'}`}
            style={{ width: `${p}%` }}
            role="meter" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}
            aria-label={goal.title}
          />
        </div>
      </div>

      {/* Update progress button — prominent, full width */}
      {!goal.completed && (
        <Button
          size="sm"
          fullWidth
          onClick={onProgress}
        >
          {t('personal.goals.updateProgress')}
        </Button>
      )}
      {goal.completed && (
        <p className="text-xs font-medium text-success text-center">{t('personal.goals.completedLabel')}</p>
      )}
    </div>
  )
}
