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
  return { url: `${data.publicUrl}?t=${Date.now()}`, error: null }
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
  // Strip fields that may not exist in the DB yet (added by later migrations).
  // This prevents 400 errors when the live DB is behind the code.
  const { duration_minutes, ...safeInput } = input
  const row: Record<string, unknown> = {
    ...safeInput,
    owner_id: ownerId,
    ...(businessId ? { business_id: businessId } : {}),
  }
  // Only include duration_minutes if it has a value (column may not exist yet)
  if (duration_minutes != null) row.duration_minutes = duration_minutes
  const { data, error } = await supabase.from('products').insert(row).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Product, error: null }
}

export async function updateProduct(id: string, patch: Partial<ProductInput>, ownerId: string): Result<Product> {
  if (!supabase) return noClient()
  // Same safe strip — omit duration_minutes unless explicitly provided
  const { duration_minutes, ...safePatch } = patch
  const safePatchFinal: Record<string, unknown> = { ...safePatch }
  if (duration_minutes != null) safePatchFinal.duration_minutes = duration_minutes
  const { data, error } = await supabase.from('products').update(safePatchFinal).eq('id', id).eq('owner_id', ownerId).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Product, error: null }
}

export async function deleteProduct(id: string, ownerId: string): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: 'Supabase is not configured.' } }
  const { error } = await supabase.from('products').delete().eq('id', id).eq('owner_id', ownerId)
  return { error: error ? { message: error.message } : null }
}
