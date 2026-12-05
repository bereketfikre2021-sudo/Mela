/**
 * imageCompress — browser-native image compression via Canvas.
 *
 * Zero dependencies. Uses the Canvas 2D API which is available in all
 * modern browsers and in PWA / offline contexts.
 *
 * Strategy:
 *  1. Decode the source File into an HTMLImageElement.
 *  2. Calculate the target dimensions, respecting a max long-edge of 800 px
 *     and preserving the original aspect ratio.
 *  3. Draw onto an OffscreenCanvas (or regular canvas as fallback).
 *  4. Export as WebP at quality 0.82. Fall back to JPEG if the browser
 *     does not support WebP encoding (Safari < 14).
 *  5. If the result is still above MAX_BYTES, reduce quality by 0.1 and
 *     retry once — handles extremely high-detail images.
 *  6. If the compressed blob is larger than the original, return the
 *     original — never make things worse.
 */

const MAX_LONG_EDGE = 800   // px — covers Retina product cards at 2×
const QUALITY       = 0.82  // good sharpness, ~50–70 KB for most photos
const MAX_BYTES     = 150_000 // 150 KB hard cap; retry with lower quality if exceeded

/** Decode a File into an HTMLImageElement (resolves when fully loaded). */
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img  = new Image()
    img.onload  = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to decode image')) }
    img.src = url
  })
}

/** Encode a canvas to a Blob at the given MIME type and quality. */
function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, mime, quality))
}

/**
 * Compress an image File for product use.
 * Returns a new File (compressed) or the original if compression would
 * make it larger or if the browser canvas is unavailable.
 */
export async function compressImage(file: File): Promise<File> {
  // Skip non-image files or already-tiny files (< 50 KB — not worth compressing)
  if (!file.type.startsWith('image/')) return file
  if (file.size < 50_000) return file

  try {
    const img = await loadImage(file)

    // Calculate target dimensions preserving aspect ratio
    const { naturalWidth: w, naturalHeight: h } = img
    let targetW = w
    let targetH = h

    if (w > MAX_LONG_EDGE || h > MAX_LONG_EDGE) {
      const scale = MAX_LONG_EDGE / Math.max(w, h)
      targetW = Math.round(w * scale)
      targetH = Math.round(h * scale)
    }

    // If original is already small enough, only re-encode to WebP
    const canvas = document.createElement('canvas')
    canvas.width  = targetW
    canvas.height = targetH

    const ctx = canvas.getContext('2d')
    if (!ctx) return file

    // Use imageSmoothingQuality for better downscale sharpness
    ctx.imageSmoothingEnabled  = true
    ctx.imageSmoothingQuality  = 'high'
    ctx.drawImage(img, 0, 0, targetW, targetH)

    // Try WebP first, fall back to JPEG
    const supportsWebP = canvas.toDataURL('image/webp').startsWith('data:image/webp')
    const mime         = supportsWebP ? 'image/webp' : 'image/jpeg'
    const ext          = supportsWebP ? 'webp' : 'jpg'

    let blob = await canvasToBlob(canvas, mime, QUALITY)

    // If still above cap, try one lower-quality pass
    if (blob && blob.size > MAX_BYTES) {
      blob = await canvasToBlob(canvas, mime, QUALITY - 0.1)
    }

    if (!blob) return file

    // Never make the file larger — return original if compressed is bigger
    if (blob.size >= file.size) return file

    // Preserve a sensible filename
    const baseName = file.name.replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.${ext}`, { type: mime })
  } catch {
    // Any canvas error — return original silently
    return file
  }
}
