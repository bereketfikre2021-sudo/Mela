/**
 * BarcodeScanner — camera-based barcode scanning via BarcodeDetector API.
 *
 * Falls back gracefully when BarcodeDetector is unavailable (iOS Safari,
 * older browsers). In that case the button simply doesn't appear.
 *
 * Usage: drop <BarcodeScanButton onDetected={barcode => ...} /> anywhere.
 * The component opens the device camera, scans one barcode, then closes.
 */
import { useRef, useState } from 'react'
import { ScanLine, X } from 'lucide-react'

interface Props {
  onDetected: (barcode: string) => void
  disabled?:  boolean
}

// Type-safe BarcodeDetector check
function isBarcodeDetectorSupported(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window
}

export function BarcodeScanButton({ onDetected, disabled }: Props) {
  const [open,     setOpen]     = useState(false)
  const [error,    setError]    = useState<string | null>(null)
  const videoRef   = useRef<HTMLVideoElement>(null)
  const streamRef  = useRef<MediaStream | null>(null)
  const rafRef     = useRef<number>(0)
  const detectedRef = useRef(false)

  if (!isBarcodeDetectorSupported()) return null

  async function startCamera() {
    setError(null)
    detectedRef.current = false
    setOpen(true)
  }

  async function initCamera() {
    if (!videoRef.current) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      streamRef.current = stream
      videoRef.current.srcObject = stream
      await videoRef.current.play()
      scan()
    } catch {
      setError('Camera access denied. Please allow camera permission.')
    }
  }

  function stopCamera() {
    cancelAnimationFrame(rafRef.current)
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    setOpen(false)
  }

  async function scan() {
    if (!videoRef.current || detectedRef.current) return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const detector = new (window as any).BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
    })
    async function frame() {
      if (!videoRef.current || detectedRef.current) return
      try {
        const barcodes = await detector.detect(videoRef.current)
        if (barcodes.length > 0) {
          detectedRef.current = true
          const code = barcodes[0].rawValue as string
          stopCamera()
          onDetected(code)
          return
        }
      } catch { /* continue scanning */ }
      rafRef.current = requestAnimationFrame(frame)
    }
    rafRef.current = requestAnimationFrame(frame)
  }

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={startCamera}
        title="Scan barcode"
        className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-secondary transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
        aria-label="Scan barcode"
      >
        <ScanLine className="h-5 w-5" aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      {/* Close button */}
      <button
        type="button"
        onClick={stopCamera}
        className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white"
        aria-label="Close scanner"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Viewfinder label */}
      <div className="absolute top-16 inset-x-0 text-center z-10">
        <p className="text-sm font-semibold text-white drop-shadow">Point camera at barcode</p>
      </div>

      {/* Camera feed */}
      <video
        ref={videoRef}
        className="h-full w-full object-cover"
        playsInline
        muted
        onCanPlay={() => void initCamera().then(scan)}
      />

      {/* Scan line overlay */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="relative h-48 w-72 rounded-2xl border-2 border-white/60">
          <div className="absolute inset-x-0 top-1/2 h-0.5 bg-primary animate-pulse" />
        </div>
      </div>

      {error && (
        <div className="absolute bottom-8 inset-x-4 rounded-xl bg-danger px-4 py-3 text-sm text-white text-center">
          {error}
        </div>
      )}
    </div>
  )
}
