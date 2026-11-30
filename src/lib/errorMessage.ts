/**
 * errorMessage — converts a raw Supabase / network error into a
 * user-friendly string that never exposes schema details or stack traces.
 *
 * Usage:
 *   notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
 */

/** Known Supabase error patterns → friendly message keys */
const PATTERNS: Array<{ test: RegExp; message: string }> = [
  { test: /could not find.*column/i,          message: 'sync' },
  { test: /schema cache/i,                    message: 'sync' },
  { test: /violates.*constraint/i,            message: 'validation' },
  { test: /duplicate.*unique/i,               message: 'duplicate' },
  { test: /jwt expired/i,                     message: 'session' },
  { test: /not authenticated/i,               message: 'session' },
  { test: /unauthorized/i,                    message: 'session' },
  { test: /permission denied/i,               message: 'permission' },
  { test: /network|fetch|failed to fetch/i,   message: 'network' },
  { test: /timeout/i,                         message: 'network' },
  { test: /storage.*object.*not found/i,      message: 'upload' },
  { test: /bucket.*not found/i,               message: 'upload' },
  { test: /avatar_url|could not find.*column|schema cache/i, message: 'sync' },
  { test: /exceeds.*limit|file.*too large/i,  message: 'fileSize' },
]

const FRIENDLY: Record<string, string> = {
  sync:       'Changes could not be saved right now. Please try again.',
  validation: 'Some information was invalid. Please check your input.',
  duplicate:  'This already exists. Try a different name.',
  session:    'Your session has expired. Please sign in again.',
  permission: 'You do not have permission to do that.',
  network:    'Network error. Check your connection and try again.',
  upload:     'File upload failed. Please try again.',
  fileSize:   'File is too large. Please choose a smaller file.',
  default:    'Something went wrong. Please try again.',
}

export function friendlyError(error: { message: string } | null | undefined): string {
  if (!error?.message) return FRIENDLY.default
  for (const { test, message } of PATTERNS) {
    if (test.test(error.message)) return FRIENDLY[message]
  }
  return FRIENDLY.default
}
