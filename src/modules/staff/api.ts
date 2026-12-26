/**
 * Staff API — Phase 12.
 *
 * All DB-mutating operations go through RPCs (SECURITY DEFINER).
 * Staff creation goes through the Edge Function (requires service_role).
 */
import { supabase } from '../../lib/supabase'
import type { ActivityLogEntry, StaffMember, StaffMemberInput, StaffPermissions } from './types'

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>

function noClient(): { data: null; error: { message: string } } {
  return { data: null, error: { message: 'Supabase is not configured.' } }
}

/** Fetch per-staff performance breakdown for a date range. */
export async function getStaffPerformance(
  ownerId:    string,
  businessId: string,
  fromTs:     string,
  toTs:       string
): Promise<{ data: StaffPerformanceRow[] | null; error: { message: string } | null }> {
  if (!supabase) return { data: null, error: { message: 'Supabase not configured.' } }
  const { data, error } = await supabase.rpc('get_staff_performance', {
    p_owner_id:    ownerId,
    p_business_id: businessId,
    p_from_ts:     fromTs,
    p_to_ts:       toTs,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as StaffPerformanceRow[], error: null }
}

export interface StaffPerformanceRow {
  staff_id:       string | null
  staff_name:     string
  sales_count:    number
  total_revenue:  number
  expenses_count: number
  total_expenses: number
}
export async function listStaff(ownerId: string, businessId?: string): Result<StaffMember[]> {
  if (!supabase) return noClient()
  let query = supabase
    .from('staff_members')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true })
    .limit(200)
  // When a businessId is supplied, scope to that business only so staff
  // from other businesses do not bleed through on multi-business accounts.
  if (businessId) query = query.eq('business_id', businessId)
  const { data, error } = await query
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as StaffMember[]) ?? [], error: null }
}

/**
 * Create a new staff member via RPC (security definer).
 * Previously used an Edge Function; replaced with a direct RPC to avoid
 * CORS issues when the Edge Function is not deployed/configured for the
 * production domain.
 */
export async function createStaffMember(
  ownerId:    string,
  businessId: string,
  input:      StaffMemberInput
): Result<StaffMember> {
  if (!supabase) return noClient()

  const { data, error } = await supabase.rpc('create_staff_member', {
    p_owner_id:    ownerId,
    p_business_id: businessId,
    p_name:        input.name,
    p_role:        input.role,
    p_pin_hash:    input.pin_hash,
    p_permissions: input.permissions,
  })

  if (error) return { data: null, error: { message: error.message } }
  return { data: data as StaffMember, error: null }
}

/** Update staff permissions via RPC. */
export async function updateStaffPermissions(
  ownerId:     string,
  staffId:     string,
  permissions: StaffPermissions
): Result<void> {
  if (!supabase) return noClient()
  const { error } = await supabase.rpc('update_staff_permissions', {
    p_owner_id:    ownerId,
    p_staff_id:    staffId,
    p_permissions: permissions,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

/** Deactivate a staff member via RPC. */
export async function deactivateStaff(ownerId: string, staffId: string): Result<void> {
  if (!supabase) return noClient()
  const { error } = await supabase.rpc('deactivate_staff', {
    p_owner_id: ownerId,
    p_staff_id: staffId,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

/** Reactivate a deactivated staff member via RPC. */
export async function reactivateStaff(ownerId: string, staffId: string): Result<void> {
  if (!supabase) return noClient()
  const { error } = await supabase.rpc('reactivate_staff', {
    p_owner_id: ownerId,
    p_staff_id: staffId,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

/** Delete a staff member via RPC. */
export async function deleteStaff(ownerId: string, staffId: string): Result<void> {
  if (!supabase) return noClient()
  const { error } = await supabase.rpc('delete_staff', {
    p_owner_id: ownerId,
    p_staff_id: staffId,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

/** Fetch the last N activity log entries for the owner, optionally scoped to a business. */
export async function getActivityLog(
  ownerId: string,
  limit = 50,
  businessId?: string
): Result<ActivityLogEntry[]> {
  if (!supabase) return noClient()
  let query = supabase
    .from('activity_log')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (businessId) query = query.eq('business_id', businessId)
  const { data, error } = await query
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as ActivityLogEntry[]) ?? [], error: null }
}
