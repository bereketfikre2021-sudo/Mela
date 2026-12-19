import type { AuthResponse } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { Business, BusinessInput, UserProfile } from './types'

/**
 * Auth + business-profile data access.
 *
 * Every function is a thin wrapper over the shared Supabase client.
 * When the client is unavailable (env vars not configured), a clear error
 * is returned in the Supabase-style `{ error }` shape.
 */

function clientUnavailableError() {
  return {
    error: { message: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' }
  } as const
}

/** Register a new owner with email + password. */
export async function signUp(email: string, password: string): Promise<AuthResponse> {
  if (!supabase) return clientUnavailableError() as unknown as AuthResponse
  return supabase.auth.signUp({ email, password })
}

/** Sign an owner in with email + password. */
export async function signIn(email: string, password: string): Promise<AuthResponse> {
  if (!supabase) return clientUnavailableError() as unknown as AuthResponse
  return supabase.auth.signInWithPassword({ email, password })
}

/** Sign the current owner out. */
export async function signOut(): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: null }
  const { error } = await supabase.auth.signOut()
  return { error: error ? { message: error.message } : null }
}

/** Begin Google OAuth. */
export async function signInWithGoogle(): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: clientUnavailableError().error.message } }
  const base = import.meta.env.VITE_APP_URL || window.location.origin
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${base}/auth/callback` }
  })
  return { error: error ? { message: error.message } : null }
}

/** Load ALL businesses owned by a user. */
export async function getBusinesses(
  userId: string
): Promise<{ data: Business[]; error: { message: string } | null }> {
  if (!supabase) return { data: [], error: { message: clientUnavailableError().error.message } }
  const { data, error, status, statusText } = await supabase
    .from('businesses')
    .select('*')
    .eq('owner_id', userId)
  if (error) {
    console.error('[getBusinesses] FULL ERROR:', {
      message: error.message,
      details: error.details,
      hint:    error.hint,
      code:    error.code,
      status,
      statusText,
    })
    return { data: [], error: { message: error.message } }
  }
  const sorted = ((data as Business[]) ?? []).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )
  return { data: sorted, error: null }
}

/** Load the user_profiles row (active_business_id). */
export async function getUserProfile(
  userId: string
): Promise<{ data: UserProfile | null; error: { message: string } | null }> {
  if (!supabase) return { data: null, error: { message: clientUnavailableError().error.message } }
  const { data, error, status, statusText } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('[getUserProfile] FULL ERROR:', {
      message: error.message,
      details: error.details,
      hint:    error.hint,
      code:    error.code,
      status,
      statusText,
    })
    return { data: null, error: { message: error.message } }
  }
  return { data: (data as UserProfile | null) ?? null, error: null }
}

/**
 * Set the active business in user_profiles (upsert).
 * This is the cloud-synced equivalent of a "last selected business" preference.
 */
export async function setActiveBusiness(
  userId: string,
  businessId: string
): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: clientUnavailableError().error.message } }
  const { error } = await supabase
    .from('user_profiles')
    .upsert({ user_id: userId, active_business_id: businessId }, { onConflict: 'user_id' })
  return { error: error ? { message: error.message } : null }
}

/** Create the owner's business profile. RLS requires owner_id = auth.uid(). */
export async function createBusiness(
  input: BusinessInput,
  userId: string
): Promise<{ data: Business | null; error: { message: string } | null }> {
  if (!supabase) return { data: null, error: { message: clientUnavailableError().error.message } }
  // Only send columns that exist in the businesses table.
  // Spreading the full BusinessInput can include fields like
  // show_product_images or avatar_url that don't exist as columns yet,
  // causing a 400 Bad Request from the DB.
  const row: Record<string, unknown> = {
    name:         input.name,
    type:         input.type,
    owner_id:     userId,
    owner_name:   input.owner_name,
    phone:        input.phone,
    language:     input.language,
    closing_time: input.closing_time ?? null,
  }
  if (input.subtype   !== undefined) row.subtype   = input.subtype ?? null
  if (input.avatar_url !== undefined) row.avatar_url = input.avatar_url ?? null
  const { data, error } = await supabase
    .from('businesses')
    .insert(row)
    .select('*')
    .single()
  if (error) {
    // Full diagnostics — message alone hides check-constraint, unique-index
    // and trigger errors behind a generic string.
    console.error('[createBusiness] FULL ERROR:', {
      message: error.message,
      details: error.details,
      hint:    error.hint,
      code:    error.code,
    })
    return { data: null, error: { message: error.message } }
  }
  return { data: data as Business, error: null }
}

/** Update a business profile, scoped by id + owner_id. */
export async function updateBusiness(
  id: string,
  patch: Partial<BusinessInput>,
  userId: string
): Promise<{ data: Business | null; error: { message: string } | null }> {
  if (!supabase) return { data: null, error: { message: clientUnavailableError().error.message } }
  const { data, error } = await supabase
    .from('businesses')
    .update(patch)
    .eq('id', id)
    .eq('owner_id', userId)
    .select('*')
    .single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Business, error: null }
}

/**
 * Send a magic-link (OTP) email so the user can log in without a password.
 */
export async function sendMagicLink(
  email: string
): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: clientUnavailableError().error.message } }
  const base = import.meta.env.VITE_APP_URL || window.location.origin
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${base}/auth/callback` },
  })
  return { error: error ? { message: error.message } : null }
}

// ---------------------------------------------------------------------------
// Legacy single-business helper kept for backward-compat during transition.
// Returns the first business in the list (or null). Prefer getBusinesses().
// ---------------------------------------------------------------------------
/** Upload a business avatar to Supabase Storage and return the public URL. */
export async function uploadBusinessAvatar(
  file: File,
  userId: string,
  businessId: string
): Promise<{ url: string | null; error: { message: string } | null }> {
  if (!supabase) return { url: null, error: { message: clientUnavailableError().error.message } }

  const BUCKET = 'business-avatars'
  // Always use a fixed path with no extension variant so repeated uploads
  // overwrite the same file and don't leave orphans in storage.
  // compressImage already re-encodes to WebP or JPEG, but we store as .jpg
  // for universal CDN compatibility.
  const path = `${userId}/${businessId}.jpg`
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { upsert: true, contentType: 'image/jpeg' })
  if (uploadError) return { url: null, error: { message: uploadError.message } }
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  // Bust the CDN cache so the new image shows immediately
  return { url: `${data.publicUrl}?t=${Date.now()}`, error: null }
}

export function mapAuthError(t: (key: string) => string, message: string): string {
  const msg = message.toLowerCase()
  if (msg.includes('invalid login') || msg.includes('invalid credentials')) return t('auth.errors.invalidCredentials')
  if (msg.includes('already registered') || msg.includes('already in use') || msg.includes('user already'))
    return t('auth.errors.emailInUse')
  if (msg.includes('email not confirmed') || msg.includes('not confirmed')) return t('auth.errors.emailNotConfirmed')
  if (msg.includes('maximum of 3') || /business limit reached|maximum \d+ business/i.test(msg)) return t('auth.errors.businessLimitReached')
  return t('auth.errors.generic')
}

/**
 * Delete a business workspace and ALL its data.
 *
 * Deletes in dependency order: child rows first, then the business row.
 * Also removes the avatar from storage if present.
 * Products, sales, expenses, customers, suppliers, purchases, inventory
 * movements, and staff are all deleted. This is permanent and unrecoverable.
 *
 * Personal workspaces cannot be deleted.
 */
export async function deleteBusiness(
  id: string,
  userId: string
): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: clientUnavailableError().error.message } }

  // Guard: personal workspace cannot be deleted.
  const { data: bizData } = await supabase
    .from('businesses')
    .select('type, avatar_url')
    .eq('id', id)
    .eq('owner_id', userId)
    .maybeSingle()
  if (bizData?.type === 'personal') {
    return { error: { message: 'Personal workspace cannot be deleted.' } }
  }

  // ── 1. Delete all business-scoped data rows ────────────────────────────
  // Order matters: tables with FKs to other tables in this list go first.
  const tables = [
    'staff_activity',
    'staff',
    'inventory_movements',
    'sale_items',
    'sales',
    'purchase_items',
    'purchases',
    'expenses',
    'customers',
    'suppliers',
    'products',
    'subscriptions',
    'payment_submissions',
    'fund_transfers',
  ]

  for (const table of tables) {
    const { error: tErr } = await supabase
      .from(table)
      .delete()
      .eq('business_id', id)
    // PGRST116 = no rows matched — fine
    if (tErr && tErr.code !== 'PGRST116') {
      // Non-fatal: log and continue — don't block business deletion over orphan rows
      console.warn(`[deleteBusiness] Failed to delete from ${table}:`, tErr.message)
    }
  }

  // Also delete rows keyed by owner_id + business_id for tables that use that pattern
  const ownerKeyedTables = ['staff', 'subscriptions', 'payment_submissions']
  for (const table of ownerKeyedTables) {
    await supabase.from(table).delete().eq('business_id', id).eq('owner_id', userId)
  }

  // ── 2. Remove avatar from storage ─────────────────────────────────────
  if (bizData?.avatar_url) {
    // Extract the storage path from the URL — format is .../business-avatars/{userId}/{businessId}.jpg
    const urlParts = bizData.avatar_url.split('/business-avatars/')
    if (urlParts.length > 1) {
      const storagePath = urlParts[1].split('?')[0] // strip cache-bust query
      await supabase.storage.from('business-avatars').remove([storagePath])
    }
  }

  // ── 3. Delete the business row itself ──────────────────────────────────
  const { error } = await supabase
    .from('businesses')
    .delete()
    .eq('id', id)
    .eq('owner_id', userId)
  return { error: error ? { message: error.message } : null }
}

/** Fetch a count summary for the business's data (for the deletion warning). */
export async function getBusinessDataSummary(userId: string): Promise<{
  products: number
  sales: number
  expenses: number
  customers: number
}> {
  if (!supabase) return { products: 0, sales: 0, expenses: 0, customers: 0 }
  const [p, s, e, c] = await Promise.all([
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    supabase.from('sales').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    supabase.from('expenses').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
  ])
  return {
    products:  p.count ?? 0,
    sales:     s.count ?? 0,
    expenses:  e.count ?? 0,
    customers: c.count ?? 0,
  }
}
/** Ensure the authenticated user has a Personal workspace, creating one if missing. Returns the workspace id. */
export async function ensurePersonalWorkspace(): Promise<{ data: string | null; error: { message: string } | null }> {
  if (!supabase) return { data: null, error: { message: clientUnavailableError().error.message } }
  const { data, error } = await supabase.rpc('ensure_personal_workspace')
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as string, error: null }
}

export async function getBusiness(
  userId: string
): Promise<{ data: Business | null; error: { message: string } | null }> {
  const { data, error } = await getBusinesses(userId)
  if (error) return { data: null, error }
  return { data: data[0] ?? null, error: null }
}
