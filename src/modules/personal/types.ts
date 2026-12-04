/**
 * Personal module types — Tasks and Goals.
 * Stored locally in IndexedDB; no Supabase table required.
 */

// ── Tasks ─────────────────────────────────────────────────────────────────────

export type TaskPriority = 'low' | 'medium' | 'high'
export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly'

export interface Task {
  id:          string        // UUID
  owner_id:    string        // auth user id — scopes data per user
  title:       string
  notes:       string | null
  priority:    TaskPriority
  due_date:    string | null // YYYY-MM-DD
  recurrence:  TaskRecurrence
  completed:   boolean
  completed_at:string | null // ISO
  reminder_at: string | null // ISO — wired to notification system
  created_at:  string        // ISO
  updated_at:  string        // ISO
}

export interface TaskInput {
  title:       string
  notes:       string | null
  priority:    TaskPriority
  due_date:    string | null
  recurrence:  TaskRecurrence
  reminder_at: string | null
}

// ── Goals ─────────────────────────────────────────────────────────────────────

export type GoalKind = 'numeric' | 'financial'

export interface Goal {
  id:           string
  owner_id:     string
  title:        string
  notes:        string | null
  kind:         GoalKind
  target_value: number       // e.g. 10000 (ETB) or 50 (km)
  current_value:number       // manually updated progress
  unit:         string       // e.g. 'ETB', 'km', 'books', 'kg'
  target_date:  string | null // YYYY-MM-DD
  completed:    boolean
  completed_at: string | null
  reminder_at:  string | null
  created_at:   string
  updated_at:   string
}

export interface GoalInput {
  title:        string
  notes:        string | null
  kind:         GoalKind
  target_value: number
  unit:         string
  target_date:  string | null
  reminder_at:  string | null
}
