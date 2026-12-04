/**
 * Personal module — IndexedDB storage for Tasks and Goals.
 *
 * Extends the existing mela_offline database (bumps to version 3).
 * All records are scoped by owner_id so multi-user devices work correctly.
 */
import type { Goal, GoalInput, Task, TaskInput } from './types'

const DB_NAME    = 'mela_offline'
const DB_VERSION = 3

let _db: IDBDatabase | null = null

function openDB(): Promise<IDBDatabase> {
  if (_db && _db.version >= DB_VERSION) return Promise.resolve(_db)
  _db = null
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = e => {
      const db = (e.target as IDBOpenDBRequest).result
      // Preserve existing stores from v1 and v2
      if (!db.objectStoreNames.contains('cache')) {
        db.createObjectStore('cache')
      }
      if (!db.objectStoreNames.contains('queue')) {
        const qs = db.createObjectStore('queue', { keyPath: 'id' })
        qs.createIndex('by_status', 'status', { unique: false })
      }
      if (!db.objectStoreNames.contains('notifications')) {
        const ns = db.createObjectStore('notifications', { keyPath: 'id' })
        ns.createIndex('by_created', 'created_at', { unique: false })
        ns.createIndex('by_read', 'read', { unique: false })
      }
      // New v3 stores
      if (!db.objectStoreNames.contains('tasks')) {
        const ts = db.createObjectStore('tasks', { keyPath: 'id' })
        ts.createIndex('by_owner', 'owner_id', { unique: false })
        ts.createIndex('by_due', 'due_date', { unique: false })
      }
      if (!db.objectStoreNames.contains('goals')) {
        const gs = db.createObjectStore('goals', { keyPath: 'id' })
        gs.createIndex('by_owner', 'owner_id', { unique: false })
        gs.createIndex('by_target', 'target_date', { unique: false })
      }
    }
    req.onsuccess = e => {
      _db = (e.target as IDBOpenDBRequest).result
      resolve(_db)
    }
    req.onerror = () => reject(req.error)
  })
}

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
