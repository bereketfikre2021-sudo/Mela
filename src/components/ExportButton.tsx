/**
 * ExportButton — one-tap Export to Excel for any page.
 *
 * Accepts a `buildSheets` async factory so the caller controls what
 * data goes in. The xlsx library is loaded lazily on first click.
 * Label defaults to t('common.export') so it translates automatically.
 */
import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { exportToXlsx, type SheetDef } from '../lib/exportXlsx'

interface Props {
  filename:    string
  buildSheets: () => SheetDef[] | Promise<SheetDef[]>
  size?:       'sm' | 'md'
  /** Explicit label override — if omitted, falls back to t('common.export') */
  label?:      string
}

export function ExportButton({ filename, buildSheets, size = 'sm', label }: Props) {
  const { t }  = useTranslation()
  const [busy, setBusy] = useState(false)

  async function handleExport() {
    setBusy(true)
    try {
      const sheets = await buildSheets()
      await exportToXlsx(filename, sheets)
    } finally {
      setBusy(false)
    }
  }

  const displayLabel = label ?? t('common.export')
  const sizeClass    = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleExport()}
      className={[
        'inline-flex items-center gap-1.5 rounded-xl border border-border',
        'bg-surface font-semibold text-secondary transition-all',
        'hover:border-primary/30 hover:text-primary active:scale-[0.97]',
        'disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        sizeClass,
      ].join(' ')}
      title={displayLabel}
    >
      {busy
        ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        : <Download className="h-3.5 w-3.5" aria-hidden="true" />
      }
      {displayLabel}
    </button>
  )
}
