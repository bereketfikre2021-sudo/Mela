/**
 * Personal module — IndexedDB storage for Tasks and Goals.
 *
 * Uses the shared openDB() from lib/db.ts (the single owner of the
 * mela_offline database connection). The tasks and goals object stores
 * are created there as part of the v3 upgrade so there is never a
 * competing open connection that would block the upgrade.
 */
import { openDB } from '../../lib/db'
import type { Goal, GoalInput, Task, TaskInput } from './types'

function now(): string { return new Date().toISOString() }
function uuid(): string { return crypto.randomUUID() }

// ── Tasks ─────────────────────────────────────────────────────────────────────

export async function tasksGetAll(ownerId: string): Promise<Task[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('tasks', 'readonly')
    const req = tx.objectStore('tasks').index('by_owner').getAll(ownerId)
    req.onsuccess = () => resolve((req.result as Task[]) ?? [])
    req.onerror   = () => reject(req.error)
  })
}

export async function taskAdd(ownerId: string, input: TaskInput): Promise<Task> {
  const db   = await openDB()
  const task: Task = {
    id:           uuid(),
    owner_id:     ownerId,
    title:        input.title,
    notes:        input.notes,
    priority:     input.priority,
    due_date:     input.due_date,
    recurrence:   input.recurrence,
    completed:    false,
    completed_at: null,
    reminder_at:  input.reminder_at,
    created_at:   now(),
    updated_at:   now(),
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tasks', 'readwrite')
    tx.objectStore('tasks').add(task)
    tx.oncomplete = () => resolve(task)
    tx.onerror    = () => reject(tx.error)
  })
}

export async function taskUpdate(task: Task): Promise<void> {
  const db = await openDB()
  const updated = { ...task, updated_at: now() }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tasks', 'readwrite')
    tx.objectStore('tasks').put(updated)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

export async function taskDelete(id: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tasks', 'readwrite')
    tx.objectStore('tasks').delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

// ── Goals ─────────────────────────────────────────────────────────────────────

export async function goalsGetAll(ownerId: string): Promise<Goal[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('goals', 'readonly')
    const req = tx.objectStore('goals').index('by_owner').getAll(ownerId)
    req.onsuccess = () => resolve((req.result as Goal[]) ?? [])
    req.onerror   = () => reject(req.error)
  })
}

export async function goalAdd(ownerId: string, input: GoalInput): Promise<Goal> {
  const db   = await openDB()
  const goal: Goal = {
    id:            uuid(),
    owner_id:      ownerId,
    title:         input.title,
    notes:         input.notes,
    kind:          input.kind,
    target_value:  input.target_value,
    current_value: 0,
    unit:          input.unit,
    target_date:   input.target_date,
    completed:     false,
    completed_at:  null,
    reminder_at:   input.reminder_at,
    created_at:    now(),
    updated_at:    now(),
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('goals', 'readwrite')
    tx.objectStore('goals').add(goal)
    tx.oncomplete = () => resolve(goal)
    tx.onerror    = () => reject(tx.error)
  })
}

export async function goalUpdate(goal: Goal): Promise<void> {
  const db = await openDB()
  const updated = { ...goal, updated_at: now() }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('goals', 'readwrite')
    tx.objectStore('goals').put(updated)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

export async function goalDelete(id: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('goals', 'readwrite')
    tx.objectStore('goals').delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}
