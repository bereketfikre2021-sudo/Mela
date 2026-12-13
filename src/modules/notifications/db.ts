/**
 * Notification storage — uses the shared openDB() from lib/db.ts.
 * Notifications are stored locally in the 'notifications' IndexedDB store,
 * never sent to Supabase.
 */
import { openDB } from '../../lib/db'
import type { AppNotification } from './types'

const STORE = 'notifications'

export async function notifAdd(n: AppNotification): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(n)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

export async function notifGetAll(): Promise<AppNotification[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => {
      const all = (req.result as AppNotification[]) ?? []
      resolve(all.sort((a, b) => b.created_at - a.created_at))
    }
    req.onerror = () => reject(req.error)
  })
}

/** Fetch notifications for a specific business (or global ones with business_id=null). */
export async function notifGetForBusiness(businessId: string | null): Promise<AppNotification[]> {
  const all = await notifGetAll()
  return all.filter(n =>
    n.business_id === businessId ||
    n.business_id === null       // global notifications shown everywhere
  )
}

export async function notifMarkRead(id: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const get   = store.get(id)
    get.onsuccess = () => {
      const item = get.result as AppNotification | undefined
      if (item) { item.read = true; store.put(item) }
      tx.oncomplete = () => resolve()
    }
    tx.onerror = () => reject(tx.error)
  })
}

export async function notifMarkAllRead(): Promise<void> {
  const db  = await openDB()
  const all = await notifGetAll()
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    all.forEach(n => { n.read = true; store.put(n) })
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

export async function notifDelete(id: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

export async function notifCountUnread(): Promise<number> {
  const all = await notifGetAll()
  return all.filter(n => !n.read).length
}

export async function notifDeleteBeforeDate(beforeTimestamp: number): Promise<void> {
  const db  = await openDB()
  const all = await notifGetAll()
  const toDelete = all.filter(n => n.created_at < beforeTimestamp)
  if (toDelete.length === 0) return
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    toDelete.forEach(n => store.delete(n.id))
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}
