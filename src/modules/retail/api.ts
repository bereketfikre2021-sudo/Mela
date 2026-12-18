import { supabase } from '../../lib/supabase'
import type { Product, ProductInput } from './types'

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>
function noClient(): { data: null; error: { message: string } } {
  return { data: null, error: { message: 'Supabase is not configured.' } }
}

/** Upload a product image to Supabase Storage, return the permanent public URL.
 *  Retries once on network failure (mobile connections are unreliable). */
export async function uploadProductImage(
  file: File,
  userId: string,
  productId: string
): Promise<{ url: string | null; error: { message: string } | null }> {
  if (!supabase) return { url: null, error: { message: 'Supabase is not configured.' } }

  // Determine extension from actual MIME type, not filename,
  // so compressed WebP files are stored with the right extension.
  const mimeToExt: Record<string, string> = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png':  'png',
    'image/gif':  'gif',
  }
  const ext  = mimeToExt[file.type] ?? file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
  const path = `${userId}/${productId}.${ext}`

  async function attemptUpload() {
    const { error: uploadError } = await supabase!.storage
      .from('product-images')
      .upload(path, file, { upsert: true, contentType: file.type })
    return uploadError
  }

  let uploadError = await attemptUpload()

  // Retry once on transient network errors
  if (uploadError && (
    uploadError.message.toLowerCase().includes('fetch') ||
    uploadError.message.toLowerCase().includes('network') ||
    uploadError.message.toLowerCase().includes('timeout')
  )) {
    await new Promise(r => setTimeout(r, 1200))
    uploadError = await attemptUpload()
  }

  if (uploadError) return { url: null, error: { message: uploadError.message } }
  const { data } = supabase.storage.from('product-images').getPublicUrl(path)
  const publicUrl = data.publicUrl

  // Probe the CDN to confirm the image is accessible before returning.
  // Edge nodes can take a few seconds to cache a newly uploaded file.
  // We try up to 4 times with backoff (0.5s, 1s, 2s, 3s).
  const probeDelays = [500, 1000, 2000, 3000]
  for (let i = 0; i < probeDelays.length; i++) {
    await new Promise(r => setTimeout(r, probeDelays[i]))
    try {
      const res = await fetch(`${publicUrl}?probe=${Date.now()}`, { method: 'HEAD', cache: 'no-store' })
      if (res.ok) break
    } catch {
      // Network error during probe — continue retrying
    }
  }

  return { url: `${publicUrl}?t=${Date.now()}`, error: null }
}

export async function getProducts(businessId?: string): Result<Product[]> {
  if (!supabase) return noClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: [], error: null }
  let q = supabase.from('products').select('*').eq('owner_id', user.id).order('sort_order', { ascending: true }).order('created_at', { ascending: false }).limit(10000)
  if (businessId) q = q.eq('business_id', businessId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as Product[]) ?? [], error: null }
}

export async function createProduct(input: ProductInput, ownerId: string, businessId?: string): Result<Product> {
  if (!supabase) return noClient()
  // Strip fields added by migrations that may not exist on the live DB yet.
  // duration_minutes: migration 0051 (apply in Supabase dashboard to enable)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { duration_minutes: _dm, ...safeInput } = input
  const row: Record<string, unknown> = {
    ...safeInput,
    // DB constraint: char_length(trim(unit)) between 1 and 30.
    unit:     (typeof safeInput.unit === 'string' && safeInput.unit.trim().length > 0)
                ? safeInput.unit.trim()
                : 'pcs',
    // DB constraint: low_stock_threshold >= 0.
    // STOCK_TRACKING_DISABLED (-1) is an in-memory sentinel; convert to null before insert.
    low_stock_threshold: (typeof safeInput.low_stock_threshold === 'number' && safeInput.low_stock_threshold < 0)
                           ? null
                           : safeInput.low_stock_threshold,
    owner_id: ownerId,
    ...(businessId ? { business_id: businessId } : {}),
  }
  const { data, error } = await supabase.from('products').insert(row).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Product, error: null }
}

export async function updateProduct(id: string, patch: Partial<ProductInput>, ownerId: string): Result<Product> {
  if (!supabase) return noClient()
  // Strip duration_minutes until migration 0051 is applied on the live DB.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { duration_minutes: _dm, ...rawPatch } = patch
  // Guard empty unit string
  const safePatch: typeof rawPatch = {
    ...rawPatch,
    ...(rawPatch.unit !== undefined
      ? { unit: (rawPatch.unit?.trim().length ?? 0) > 0 ? rawPatch.unit!.trim() : 'pcs' }
      : {}),
    ...(rawPatch.low_stock_threshold !== undefined
      ? { low_stock_threshold: (typeof rawPatch.low_stock_threshold === 'number' && rawPatch.low_stock_threshold < 0)
            ? null
            : rawPatch.low_stock_threshold }
      : {}),
  }
  const { data, error } = await supabase.from('products').update(safePatch).eq('id', id).eq('owner_id', ownerId).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Product, error: null }
}

export async function deleteProduct(id: string, ownerId: string): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: 'Supabase is not configured.' } }
  const { error } = await supabase.from('products').delete().eq('id', id).eq('owner_id', ownerId)
  return { error: error ? { message: error.message } : null }
}
