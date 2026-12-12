/**
 * ProductImage — <img> with automatic retry on CDN propagation delays.
 *
 * Supabase Storage uses a global CDN. After upload the image is in the
 * origin bucket immediately but edge nodes can take a few seconds to
 * cache it. This component retries up to 4 times with exponential backoff
 * by appending a fresh cache-buster query parameter each attempt, so the
 * browser bypasses the stale (or not-yet-populated) edge cache.
 */
import { useState, useEffect } from 'react'

interface Props {
  src: string
  alt: string
  className?: string
  fallback?: React.ReactNode
}

const MAX_RETRIES = 4
const RETRY_DELAYS = [800, 1600, 3000, 5000] // ms between attempts

export function ProductImage({ src, alt, className = '', fallback }: Props) {
  const [attempt,  setAttempt]  = useState(0)
  const [failed,   setFailed]   = useState(false)
  const [currentSrc, setCurrentSrc] = useState(src)

  // Reset when src prop changes (different product)
  useEffect(() => {
    setAttempt(0)
    setFailed(false)
    setCurrentSrc(src)
  }, [src])

  function handleError() {
    if (attempt >= MAX_RETRIES) {
      setFailed(true)
      return
    }
    const delay = RETRY_DELAYS[attempt] ?? 5000
    setTimeout(() => {
      const next = attempt + 1
      setAttempt(next)
      // Strip any existing ?t= param then add a fresh one
      const base = src.split('?')[0]
      setCurrentSrc(`${base}?t=${Date.now()}`)
    }, delay)
  }

  if (failed) {
    return <>{fallback ?? null}</>
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      className={className}
      onError={handleError}
    />
  )
}
