/**
 * exportXlsx — thin wrapper around the xlsx library for one-tap data export.
 *
 * Uses dynamic import so the xlsx bundle (~500 KB) is only loaded when the
 * user actually clicks Export — not on every page load.
 */

export interface SheetDef {
  name:    string
  headers: string[]
  rows:    (string | number | null)[][]
}

/**
 * Build an .xlsx file with one or more sheets and trigger a download.
 * @param filename  e.g. "mela-sales-report.xlsx"
 * @param sheets    array of sheet definitions
 */
export async function exportToXlsx(filename: string, sheets: SheetDef[]): Promise<void> {
  const XLSX = await import('xlsx')

  const wb = XLSX.utils.book_new()

  for (const sheet of sheets) {
    const data = [sheet.headers, ...sheet.rows]
    const ws   = XLSX.utils.aoa_to_sheet(data)

    // Bold header row
    const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1')
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cellAddr = XLSX.utils.encode_cell({ r: 0, c: col })
      if (ws[cellAddr]) {
        ws[cellAddr].s = { font: { bold: true } }
      }
    }

    // Auto column widths (approximate)
    const colWidths = sheet.headers.map((h, ci) => {
      const maxData = sheet.rows.reduce((max, row) => {
        const val = row[ci]
        return Math.max(max, val !== null ? String(val).length : 0)
      }, h.length)
      return { wch: Math.min(maxData + 2, 40) }
    })
    ws['!cols'] = colWidths

    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31)) // sheet names max 31 chars
  }

  XLSX.writeFile(wb, filename)
}

/** Format a number as ETB string for export cells. */
export function xlsxETB(n: number): string {
  return `ETB ${n.toFixed(2)}`
}
