/**
 * React hook: load the authenticated owner's product list for the active business.
 * Serves cached data when offline; updates cache on successful fetch.
 */
import { useCallback, useEffect, useState } from 'react'
import { getProducts } from './api'
import { cacheGet, cacheSet } from '../../lib/db'
import { useAuth } from '../auth/AuthContext'
import type { Product } from './types'

const CACHE_KEY_PREFIX = 'products_list'
type Status = 'loading' | 'loaded' | 'error'

export function useProducts() {
  const { activeBusiness } = useAuth()
  // Scope cache key to business — prevents cross-business cache contamination
  const cacheKey = `${CACHE_KEY_PREFIX}_${activeBusiness?.id ?? 'default'}`

  const [products, setProducts] = useState<Product[]>([])
  const [status, setStatus]     = useState<Status>('loading')
  const [errorMessage, setErrorMessage] = useState('')

  const load = useCallback(async () => {
    setStatus('loading')

    // Try Supabase first
    if (navigator.onLine) {
      const { data, error } = await getProducts(activeBusiness?.id)
      if (!error && data) {
        setProducts(data)
        setStatus('loaded')
        // Update cache scoped to this business
        void cacheSet(cacheKey, data)
        return
      }
    }

    // Offline or failed — serve cache scoped to this business
    const cached = await cacheGet<Product[]>(cacheKey)
    if (cached && cached.length > 0) {
      setProducts(cached)
      setStatus('loaded')
      return
    }

    // Nothing available
    if (!navigator.onLine) {
      setProducts([])
      setStatus('loaded') // empty but not error — graceful offline
      return
    }

    // Real error while online
    const { data, error } = await getProducts(activeBusiness?.id)
    if (error) { setErrorMessage(error.message); setStatus('error'); return }
    setProducts(data)
    setStatus('loaded')
  }, [activeBusiness?.id, cacheKey])

  useEffect(() => { void load() }, [load])

  return { products, status, errorMessage, reload: load }
}
