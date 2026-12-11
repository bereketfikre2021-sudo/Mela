/**
 * cashDrawer — simple local cash drawer state per business per day.
 *
 * Stored in localStorage so it survives page refreshes but resets
 * naturally each day (key includes the date string).
 * Not synced to server — it's a shift-level reconciliation tool.
 */

function key(businessId: string, dateStr: string): string {
  return `mela_drawer_${businessId}_${dateStr}`
}

export interface DrawerState {
  openingBalance: number   // cash set at start of day
  setAt: string            // ISO timestamp when it was set
}

export function getDrawerState(businessId: string, dateStr: string): DrawerState | null {
  try {
    const raw = localStorage.getItem(key(businessId, dateStr))
    if (!raw) return null
    return JSON.parse(raw) as DrawerState
  } catch {
    return null
  }
}

export function setDrawerState(businessId: string, dateStr: string, opening: number): DrawerState {
  const state: DrawerState = { openingBalance: opening, setAt: new Date().toISOString() }
  try {
    localStorage.setItem(key(businessId, dateStr), JSON.stringify(state))
  } catch {
    // localStorage full or unavailable — ignore
  }
  return state
}

export function clearDrawerState(businessId: string, dateStr: string): void {
  try {
    localStorage.removeItem(key(businessId, dateStr))
  } catch { /* ignore */ }
}
