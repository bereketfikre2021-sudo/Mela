/**
 * Web Contacts API — available on Chrome for Android, Samsung Internet.
 * Shared type definition used by CustomerForm and SupplierForm.
 */

export interface ContactsEntry {
  name?: string[]
  tel?: string[]
  email?: string[]
}

export interface ContactsManagerAPI {
  select(properties: string[], options?: { multiple?: boolean }): Promise<ContactsEntry[]>
  getProperties(): Promise<string[]>
}

declare global {
  interface Navigator {
    contacts?: ContactsManagerAPI
  }
}

/** Returns true when the browser supports the Contacts Picker API. */
export function hasContactsPicker(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.contacts
}

/** Open the native contacts picker and return the first selected entry. */
export async function pickContact(): Promise<ContactsEntry | null> {
  if (!navigator.contacts) return null
  try {
    const results = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: false })
    return results[0] ?? null
  } catch {
    // User cancelled or permission denied
    return null
  }
}
