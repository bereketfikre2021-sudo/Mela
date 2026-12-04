/**
 * TasksPage — personal tasks manager.
 * Create, edit, complete and delete tasks with optional due date, priority
 * and recurring schedule. Pending / completed views.
 * Personal users only — gated in App.tsx routing.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronUp, Circle, Pencil, Plus, Trash2 } from 'lucide-react'

import { Button }          from '../../design-system/Button'
import { Dialog }          from '../../design-system/Dialog'
import { EmptyState }      from '../../design-system/EmptyState'
import { Input }           from '../../design-system/Input'
import { Skeleton }        from '../../design-system/LoadingState'
import { useNotification } from '../../design-system/Notification'
import { Select }          from '../../design-system/Select'
import { useAuth }         from '../../modules/auth/AuthContext'
import { taskAdd, taskDelete, tasksGetAll, taskUpdate } from '../../modules/personal/db'
import type { Task, TaskInput, TaskPriority, TaskRecurrence } from '../../modules/personal/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return new Date(Number(y), Number(m)-1, Number(d))
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function isOverdue(task: Task): boolean {
  if (!task.due_date || task.completed) return false
  return task.due_date < todayISO()
}

function isDueToday(task: Task): boolean {
  if (!task.due_date || task.completed) return false
  return task.due_date === todayISO()
}

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  low:    'text-muted border-border',
  medium: 'text-warning border-warning/40',
  high:   'text-danger border-danger/40',
}

const PRIORITY_DOT: Record<TaskPriority, string> = {
  low:    'bg-muted',
  medium: 'bg-warning',
  high:   'bg-danger',
}

// ── Empty form ────────────────────────────────────────────────────────────────

const EMPTY_INPUT: TaskInput = {
  title:       '',
  notes:       null,
  priority:    'medium',
  due_date:    null,
  recurrence:  'none',
  reminder_at: null,
}

// ── Page ──────────────────────────────────────────────────────────────────────

type DialogMode = 'add' | 'edit' | 'delete' | null

export function TasksPage() {
  const { t }       = useTranslation()
  const { user }    = useAuth()
  const { notify }  = useNotification()

  const [tasks,      setTasks]      = useState<Task[]>([])
  const [loading,    setLoading]    = useState(true)
  const [showDone,   setShowDone]   = useState(false)
  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const [editing,    setEditing]    = useState<Task | null>(null)
  const [form,       setForm]       = useState<TaskInput>(EMPTY_INPUT)
  const [submitting, setSubmitting] = useState(false)
  const [titleError, setTitleError] = useState('')

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    const all = await tasksGetAll(user.id)
    // Sort: pending first by due_date (nulls last), then completed by completed_at desc
    all.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1
      if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date)
      if (a.due_date) return -1
      if (b.due_date) return 1
      return a.created_at.localeCompare(b.created_at)
    })
    setTasks(all)
    setLoading(false)
  }, [user])

  useEffect(() => { void load() }, [load])

  function openAdd() {
    setForm(EMPTY_INPUT)
    setTitleError('')
    setEditing(null)
    setDialogMode('add')
  }

  function openEdit(task: Task) {
    setForm({
      title:       task.title,
      notes:       task.notes,
      priority:    task.priority,
      due_date:    task.due_date,
      recurrence:  task.recurrence,
      reminder_at: task.reminder_at,
    })
    setTitleError('')
    setEditing(task)
    setDialogMode('edit')
  }

  function openDelete(task: Task) {
    setEditing(task)
    setDialogMode('delete')
  }

  function closeDialog() {
    setDialogMode(null)
    setEditing(null)
  }

  async function handleSave() {
    if (!user) return
    if (!form.title.trim()) { setTitleError(t('validation.required')); return }
    setSubmitting(true)
    if (dialogMode === 'add') {
      await taskAdd(user.id, { ...form, title: form.title.trim() })
      notify({ tone: 'success', title: t('personal.tasks.added') })
    } else if (dialogMode === 'edit' && editing) {
      await taskUpdate({
        ...editing,
        title:       form.title.trim(),
        notes:       form.notes,
        priority:    form.priority,
        due_date:    form.due_date,
        recurrence:  form.recurrence,
        reminder_at: form.reminder_at,
      })
      notify({ tone: 'success', title: t('personal.tasks.updated') })
    }
    setSubmitting(false)
    closeDialog()
    await load()
  }

  async function handleDelete() {
    if (!editing) return
    setSubmitting(true)
    await taskDelete(editing.id)
    setSubmitting(false)
    notify({ tone: 'success', title: t('personal.tasks.deleted') })
    closeDialog()
    await load()
  }

  async function toggleComplete(task: Task) {
    const updated: Task = {
      ...task,
      completed:    !task.completed,
      completed_at: !task.completed ? new Date().toISOString() : null,
    }
    await taskUpdate(updated)
    await load()
  }

  const pending   = tasks.filter(t => !t.completed)
  const completed = tasks.filter(t => t.completed)

  const priorityOptions = [
    { value: 'low',    label: t('personal.tasks.priority.low')    },
    { value: 'medium', label: t('personal.tasks.priority.medium') },
    { value: 'high',   label: t('personal.tasks.priority.high')   },
  ]

  const recurrenceOptions = [
    { value: 'none',    label: t('personal.tasks.recurrence.none')    },
    { value: 'daily',   label: t('personal.tasks.recurrence.daily')   },
    { value: 'weekly',  label: t('personal.tasks.recurrence.weekly')  },
    { value: 'monthly', label: t('personal.tasks.recurrence.monthly') },
  ]

  if (loading) return (
    <div className="py-6 space-y-3">
      <Skeleton className="h-8 w-40" />
      {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
    </div>
  )

  return (
    <>
      <div className="py-4 md:py-8 space-y-5">

        {/* Header */}
        <div className="page-header">
          <h1 className="heading text-2xl">{t('personal.tasks.title')}</h1>
          <Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
            {t('personal.tasks.add')}
          </Button>
        </div>

        {/* Pending tasks */}
        {pending.length === 0 ? (
          <EmptyState
            icon={Check}
            title={t('personal.tasks.empty.title')}
            description={t('personal.tasks.empty.desc')}
            action={<Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>{t('personal.tasks.add')}</Button>}
          />
        ) : (
          <div className="space-y-2">
            {pending.map(task => (
              <TaskRow
                key={task.id}
                task={task}
                onToggle={() => void toggleComplete(task)}
                onEdit={() => openEdit(task)}
                onDelete={() => openDelete(task)}
              />
            ))}
          </div>
        )}

        {/* Completed toggle */}
        {completed.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowDone(v => !v)}
              className="flex items-center gap-2 text-sm font-medium text-secondary hover:text-text"
            >
              {showDone ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {t('personal.tasks.completedSection', { count: completed.length })}
            </button>
            {showDone && (
              <div className="mt-2 space-y-2">
                {completed.map(task => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onToggle={() => void toggleComplete(task)}
                    onEdit={() => openEdit(task)}
                    onDelete={() => openDelete(task)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Add / Edit dialog ──────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'add' || dialogMode === 'edit'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={dialogMode === 'add' ? t('personal.tasks.add') : t('personal.tasks.edit')}
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={submitting}>{t('common.cancel')}</Button>
            <Button loading={submitting} onClick={() => void handleSave()}>{t('common.save')}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label={t('personal.tasks.form.title')}
            value={form.title}
            onChange={e => { setForm(f => ({ ...f, title: e.target.value })); setTitleError('') }}
            error={titleError}
            autoComplete="off"
            maxLength={200}
          />
          <Input
            label={t('personal.tasks.form.notes')}
            value={form.notes ?? ''}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value || null }))}
            maxLength={500}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label={t('personal.tasks.form.priority')}
              options={priorityOptions}
              value={form.priority}
              onChange={e => setForm(f => ({ ...f, priority: e.target.value as TaskPriority }))}
            />
            <Select
              label={t('personal.tasks.form.recurrence')}
              options={recurrenceOptions}
              value={form.recurrence}
              onChange={e => setForm(f => ({ ...f, recurrence: e.target.value as TaskRecurrence }))}
            />
          </div>
          <Input
            label={t('personal.tasks.form.dueDate')}
            type="date"
            value={form.due_date ?? ''}
            onChange={e => setForm(f => ({ ...f, due_date: e.target.value || null }))}
          />
        </div>
      </Dialog>

      {/* ── Delete dialog ──────────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'delete'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('personal.tasks.delete.title')}
        description={t('personal.tasks.delete.desc', { title: editing?.title ?? '' })}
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

// ── Task row ──────────────────────────────────────────────────────────────────

function TaskRow({ task, onToggle, onEdit, onDelete }: {
  task: Task
  onToggle: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const overdue = isOverdue(task)
  const today   = isDueToday(task)

  return (
    <div className={[
      'flex items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
      task.completed ? 'border-border bg-background opacity-60' : 'border-border bg-surface',
    ].join(' ')}>

      {/* Complete toggle */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={task.completed ? t('personal.tasks.markPending') : t('personal.tasks.markComplete')}
        className="mt-0.5 shrink-0"
      >
        {task.completed
          ? <Check className="h-5 w-5 text-success" aria-hidden="true" />
          : <Circle className={`h-5 w-5 ${PRIORITY_COLOR[task.priority]}`} aria-hidden="true" />
        }
      </button>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium leading-snug ${task.completed ? 'line-through text-muted' : 'text-text'}`}>
          {task.title}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {/* Priority dot */}
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[task.priority]}`} aria-hidden="true" />
          <span className="text-xs text-muted">{t(`personal.tasks.priority.${task.priority}`)}</span>
          {/* Due date */}
          {task.due_date && (
            <span className={`text-xs font-medium ${overdue ? 'text-danger' : today ? 'text-warning' : 'text-secondary'}`}>
              {overdue ? '⚠ ' : ''}{fmtDate(task.due_date)}
            </span>
          )}
          {/* Recurrence */}
          {task.recurrence !== 'none' && (
            <span className="text-xs text-secondary">↻ {t(`personal.tasks.recurrence.${task.recurrence}`)}</span>
          )}
          {/* Notes preview */}
          {task.notes && (
            <span className="text-xs text-muted truncate max-w-[180px]">{task.notes}</span>
          )}
        </div>
      </div>

      {/* Actions */}
      {!task.completed && (
        <button type="button" onClick={onEdit}
          aria-label={t('personal.tasks.edit')}
          className="shrink-0 rounded p-1.5 text-secondary hover:bg-background hover:text-text">
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
      <button type="button" onClick={onDelete}
        aria-label={t('personal.tasks.delete.title')}
        className="shrink-0 rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger">
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
