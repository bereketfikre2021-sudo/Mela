/**
 * imageCompress — browser-native image compression via Canvas.
 * Zero dependencies. Uses HTMLCanvasElement which works in all browsers
 * including PWA / offline contexts.
 */

const MAX_LONG_EDGE = 800
const QUALITY       = 0.82
const MAX_BYTES     = 150_000

/**
 * Compress a File to a web-safe image (WebP or JPEG) suitable for upload.
 *
 * Always re-encodes to a web-safe format — this handles HEIC/HEIF from
 * iPhones and any other format the browser can decode but not display.
 * Returns the original file only if canvas is unavailable.
 */
export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file

  return new Promise<File>(resolve => {
    // Create a blob URL and load it into an image element
    const url = URL.createObjectURL(file)
    const img  = new Image()

    img.onload = () => {
      // Revoke AFTER we're done with the img — here we know dimensions but
      // haven't drawn yet, so keep the url alive until after drawImage.
      const { naturalWidth: w, naturalHeight: h } = img

      let targetW = w
      let targetH = h
      if (w > MAX_LONG_EDGE || h > MAX_LONG_EDGE) {
        const scale = MAX_LONG_EDGE / Math.max(w, h)
        targetW = Math.round(w * scale)
        targetH = Math.round(h * scale)
      }
      // Guard against zero dimensions (corrupt file)
      if (targetW < 1 || targetH < 1) {
        URL.revokeObjectURL(url)
        resolve(file)
        return
      }

      const canvas = document.createElement('canvas')
      canvas.width  = targetW
      canvas.height = targetH
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(url)
        resolve(file)
        return
      }

      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, targetW, targetH)

      // Now safe to revoke — drawImage has captured the pixel data
      URL.revokeObjectURL(url)

      // Pick encoding: WebP preferred, JPEG fallback
      const supportsWebP = canvas.toDataURL('image/webp').startsWith('data:image/webp')
      const mime = supportsWebP ? 'image/webp' : 'image/jpeg'
      const ext  = supportsWebP ? 'webp' : 'jpg'
      const baseName = file.name.replace(/\.[^.]+$/, '')

      canvas.toBlob(blob1 => {
        if (!blob1) { resolve(file); return }

        if (blob1.size > MAX_BYTES) {
          // One retry at lower quality
          canvas.toBlob(blob2 => {
            const best = blob2 ?? blob1
            resolve(new File([best], `${baseName}.${ext}`, { type: mime }))
          }, mime, QUALITY - 0.1)
        } else {
          resolve(new File([blob1], `${baseName}.${ext}`, { type: mime }))
        }
      }, mime, QUALITY)
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(file) // fallback to original
    }

    img.src = url
  })
}
