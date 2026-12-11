/**
 * ReceiptPhotoUpload — tap-to-capture receipt photo for expenses.
 *
 * - On mobile: opens camera or photo library via <input capture="environment">
 * - Compresses before upload using existing imageCompress util
 * - Uploads to Supabase Storage bucket "receipts" (public)
 * - Calls onUploaded(url) on success, onClear() when removed
 * - Shows a thumbnail + remove button when a URL is set
 */
import { useRef, useState } from 'react'
import { Camera, X, Loader2, ImageIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { compressImage } from '../lib/imageCompress'

interface Props {
  value:      string | null    // current receipt_url
  onUploaded: (url: string) => void
  onClear:    () => void
  ownerId:    string
}

export function ReceiptPhotoUpload({ value, onUploaded, onClear, ownerId }: Props) {
  const inputRef   = useRef<HTMLInputElement>(null)
  const [busy,  setBusy]  = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFile(file: File) {
    if (!supabase) { setError('Storage not configured.'); return }
    setBusy(true)
    setError(null)
    try {
      const compressed = await compressImage(file)
      const ext  = compressed.name.split('.').pop() ?? 'jpg'
      const path = `${ownerId}/${Date.now()}.${ext}`
      
      // Try receipts bucket first
      let uploadError = null
      let { error: upErr } = await supabase.storage
        .from('receipts')
        .upload(path, compressed, { upsert: false, contentType: compressed.type })
      
      uploadError = upErr
      
      // If receipts bucket fails, fall back to avatars bucket with receipts/ prefix
      if (uploadError) {
        const fallbackPath = `receipts/${path}`
        const { error: fallbackErr } = await supabase.storage
          .from('avatars')
          .upload(fallbackPath, compressed, { upsert: false, contentType: compressed.type })
        
        if (fallbackErr) {
          // Both failed — surface the original error
          setError(`Upload failed: ${uploadError.message}. Fallback also failed: ${fallbackErr.message}`)
          return
        }
        
        // Fallback succeeded
        const { data } = supabase.storage.from('avatars').getPublicUrl(fallbackPath)
        onUploaded(data.publicUrl)
        setBusy(false)
        return
      }
      
      // Primary bucket succeeded
      const { data } = supabase.storage.from('receipts').getPublicUrl(path)
      onUploaded(data.publicUrl)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) void handleFile(file)
    // Reset input so the same file can be re-selected after clearing
    e.target.value = ''
  }

  // ── Already has a photo ────────────────────────────────────────────────────
  if (value) {
    return (
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-secondary">Receipt photo</p>
        <div className="relative inline-block">
          <img
            src={value}
            alt="Receipt"
            className="max-h-40 w-auto rounded-xl border border-border object-contain"
          />
          <button
            type="button"
            onClick={onClear}
            aria-label="Remove receipt photo"
            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-danger text-white shadow-sm hover:bg-danger/90"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    )
  }

  // ── Upload button ──────────────────────────────────────────────────────────
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-secondary">Receipt photo <span className="font-normal text-muted">(optional)</span></p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={onChange}
        aria-label="Attach receipt photo"
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 py-3 text-sm font-medium text-secondary transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-60"
      >
        {busy
          ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          : <Camera className="h-4 w-4" aria-hidden="true" />
        }
        {busy ? 'Uploading…' : 'Attach receipt'}
        {!busy && <ImageIcon className="ml-auto h-3.5 w-3.5 text-muted" aria-hidden="true" />}
      </button>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  )
}
