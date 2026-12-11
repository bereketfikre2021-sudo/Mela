/**
 * printInvoice — zero-dependency invoice PDF generation via window.print().
 *
 * Injects a hidden <div> with a complete, self-contained HTML document into
 * the page, opens a print window that contains only that content, then
 * removes the element. The user gets the browser's native print dialog where
 * they can choose "Save as PDF", send to a Bluetooth printer, etc.
 *
 * Works in all browsers including Android Chrome PWA.
 */

export interface InvoiceData {
  // Sale
  invoiceNumber:  string
  invoiceDate:    string        // ISO
  dueDate?:       string | null // ISO — set for pending/partial
  paymentStatus:  'paid' | 'partial' | 'pending' | 'cancelled'
  paymentMethod:  string        // display label already resolved by caller
  items: {
    name:       string
    quantity:   number
    unitPrice:  number
    lineTotal:  number
  }[]
  subtotal:   number
  total:      number
  amountPaid: number
  notes?:     string | null

  // Customer
  customerName?: string | null

  // Business
  businessName:  string
  businessPhone: string | null
  businessType?: string | null  // e.g. "Sentify Perfume · Retail"
}

// ── Helpers ────────────────────────────────────────────────────────────────

function fmtETB(n: number): string {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'long', day: 'numeric',
  })
}

function statusLabel(s: InvoiceData['paymentStatus']): string {
  if (s === 'paid')      return 'PAID'
  if (s === 'partial')   return 'PARTIALLY PAID'
  if (s === 'pending')   return 'UNPAID'
  if (s === 'cancelled') return 'CANCELLED'
  return 'UNKNOWN'
}

function statusColor(s: InvoiceData['paymentStatus']): string {
  if (s === 'paid')    return '#1c6b53'
  if (s === 'partial') return '#8e5a16'
  if (s === 'pending') return '#8e5a16'
  return '#6b7280'
}

function statusBg(s: InvoiceData['paymentStatus']): string {
  if (s === 'paid')    return '#d9f0e4'
  if (s === 'partial') return '#f3e7c9'
  if (s === 'pending') return '#f3e7c9'
  return '#f3f4f6'
}

// ── HTML builder ───────────────────────────────────────────────────────────

function buildInvoiceHTML(inv: InvoiceData): string {
  const balance = inv.total - inv.amountPaid

  const itemRows = inv.items.map(item => `
    <tr>
      <td class="item-name">${escHtml(item.name)}</td>
      <td class="num">${item.quantity}</td>
      <td class="num">${fmtETB(item.unitPrice)}</td>
      <td class="num bold">${fmtETB(item.lineTotal)}</td>
    </tr>
  `).join('')

  const paidRow = inv.amountPaid > 0 && inv.paymentStatus !== 'paid' ? `
    <tr class="summary-row">
      <td colspan="3" class="summary-label">Amount paid</td>
      <td class="num">${fmtETB(inv.amountPaid)}</td>
    </tr>
    <tr class="summary-row balance-row">
      <td colspan="3" class="summary-label bold">Balance due</td>
      <td class="num bold">${fmtETB(balance)}</td>
    </tr>
  ` : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Invoice ${escHtml(inv.invoiceNumber)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: 13px;
    color: #25292A;
    background: #fff;
    padding: 40px;
    max-width: 720px;
    margin: 0 auto;
  }

  /* ── Header ── */
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 32px;
    padding-bottom: 24px;
    border-bottom: 2px solid #12_3D35;
  }
  .business-name {
    font-size: 22px;
    font-weight: 700;
    color: #12_3D35;
    letter-spacing: -0.5px;
  }
  .business-meta {
    margin-top: 4px;
    font-size: 12px;
    color: #58685F;
  }
  .invoice-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    color: #58685F;
    text-align: right;
  }
  .invoice-number {
    font-size: 20px;
    font-weight: 700;
    color: #12_3D35;
    text-align: right;
    margin-top: 2px;
  }

  /* ── Status badge ── */
  .status-badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    margin-bottom: 24px;
  }

  /* ── Meta grid ── */
  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 28px;
  }
  .meta-block dt {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #58685F;
    margin-bottom: 3px;
  }
  .meta-block dd {
    font-size: 13px;
    font-weight: 500;
    color: #25292A;
  }

  /* ── Items table ── */
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 0;
  }
  thead th {
    background: #F7F7F2;
    padding: 10px 12px;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #58685F;
    border-bottom: 1px solid #E7E5DC;
  }
  thead th:not(:first-child) { text-align: right; }
  tbody td {
    padding: 10px 12px;
    border-bottom: 1px solid #E7E5DC;
    vertical-align: middle;
  }
  tbody tr:last-child td { border-bottom: none; }
  .item-name { font-weight: 500; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .bold { font-weight: 700; }

  /* ── Summary rows ── */
  .summary-section {
    border-top: 2px solid #E7E5DC;
    margin-top: 0;
  }
  .summary-row td {
    padding: 8px 12px;
    border-bottom: 1px solid #F0EEE5;
  }
  .summary-row:last-child td { border-bottom: none; }
  .summary-label {
    font-size: 12px;
    color: #58685F;
    text-align: right;
    padding-right: 12px;
  }
  .total-row td {
    padding: 12px;
    background: #F7F7F2;
  }
  .total-row .summary-label {
    font-size: 13px;
    font-weight: 700;
    color: #25292A;
  }
  .total-row .num {
    font-size: 18px;
    font-weight: 700;
    color: #12_3D35;
  }
  .balance-row .num { color: #8e5a16; }

  /* ── Notes ── */
  .notes-section {
    margin-top: 24px;
    padding: 14px 16px;
    background: #F7F7F2;
    border-radius: 8px;
    border-left: 3px solid #E7E5DC;
  }
  .notes-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #58685F;
    margin-bottom: 4px;
  }
  .notes-text {
    font-size: 12px;
    color: #25292A;
    line-height: 1.5;
  }

  /* ── Footer ── */
  .footer {
    margin-top: 36px;
    padding-top: 16px;
    border-top: 1px solid #E7E5DC;
    text-align: center;
    font-size: 11px;
    color: #58685F;
  }

  /* ── Print styles ── */
  @media print {
    body { padding: 20px; }
    @page { margin: 15mm; size: A4; }
  }
</style>
</head>
<body>

  <!-- Header -->
  <div class="header">
    <div>
      <div class="business-name">${escHtml(inv.businessName)}</div>
      ${inv.businessPhone ? `<div class="business-meta">📞 ${escHtml(inv.businessPhone)}</div>` : ''}
      ${inv.businessType ? `<div class="business-meta">${escHtml(inv.businessType)}</div>` : ''}
    </div>
    <div>
      <div class="invoice-label">Invoice</div>
      <div class="invoice-number">${escHtml(inv.invoiceNumber)}</div>
    </div>
  </div>

  <!-- Status -->
  <div class="status-badge" style="background:${statusBg(inv.paymentStatus)};color:${statusColor(inv.paymentStatus)}">
    ${statusLabel(inv.paymentStatus)}
  </div>

  <!-- Meta -->
  <dl class="meta-grid">
    <div class="meta-block">
      <dt>Date</dt>
      <dd>${fmtDate(inv.invoiceDate)}</dd>
    </div>
    <div class="meta-block">
      <dt>Payment</dt>
      <dd>${escHtml(inv.paymentMethod)}</dd>
    </div>
    ${inv.customerName ? `
    <div class="meta-block">
      <dt>Bill to</dt>
      <dd>${escHtml(inv.customerName)}</dd>
    </div>` : ''}
    ${inv.dueDate ? `
    <div class="meta-block">
      <dt>Due date</dt>
      <dd>${fmtDate(inv.dueDate)}</dd>
    </div>` : ''}
  </dl>

  <!-- Items table -->
  <table>
    <thead>
      <tr>
        <th style="text-align:left">Description</th>
        <th>Qty</th>
        <th>Unit price</th>
        <th>Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>

  <!-- Totals -->
  <table class="summary-section">
    <tbody>
      <tr class="summary-row total-row">
        <td colspan="3" class="summary-label bold">Total</td>
        <td class="num bold">${fmtETB(inv.total)}</td>
      </tr>
      ${paidRow}
    </tbody>
  </table>

  ${inv.notes ? `
  <div class="notes-section">
    <div class="notes-label">Notes</div>
    <div class="notes-text">${escHtml(inv.notes)}</div>
  </div>` : ''}

  <div class="footer">
    Thank you for your business! &nbsp;·&nbsp; Powered by Mela
  </div>

</body>
</html>`
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Open the browser's print dialog pre-loaded with the invoice.
 * On mobile Chrome/PWA the user can "Share → Save as PDF".
 * On desktop they get "Print" or "Save as PDF" depending on the OS.
 */
export function printInvoice(inv: InvoiceData): void {
  const html = buildInvoiceHTML(inv)

  // Open a new window, write the HTML, then print it.
  // Using a new window avoids injecting print CSS into the app's own stylesheet.
  const win = window.open('', '_blank', 'width=800,height=900')
  if (!win) {
    // Popup blocked — fallback: inject into an iframe
    const iframe = document.createElement('iframe')
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:800px;height:600px;border:none'
    document.body.appendChild(iframe)
    const doc = iframe.contentWindow?.document
    if (doc) {
      doc.open(); doc.write(html); doc.close()
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    }
    // Remove after a delay to allow the print dialog to open
    setTimeout(() => document.body.removeChild(iframe), 5000)
    return
  }

  win.document.open()
  win.document.write(html)
  win.document.close()
  // Wait for fonts/images to load, then print
  win.onload = () => {
    win.focus()
    win.print()
    // Don't close — the user may need to interact with the print dialog
  }
  // Fallback if onload doesn't fire (e.g. some mobile browsers)
  setTimeout(() => { if (!win.closed) { win.focus(); win.print() } }, 800)
}
