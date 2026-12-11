/**
 * ReceiptSheet — shareable receipt after a completed sale.
 *
 * Renders a clean visual receipt (shown post-checkout) and exposes:
 *   - buildReceiptText()  → plain-text string for Web Share / clipboard
 *   - <ReceiptSheet />    → visual receipt card shown in the success state
 *
 * No external dependencies. Uses only the data already available from the
 * completed sale payload + business profile.
 */
import { Copy, FileText, Share2, Check } from 'lucide-react'
import { useState } from 'react'
import type { CartItem, PaymentMethod } from '../modules/retail/types'
import { printInvoice } from '../lib/printInvoice'

export interface ReceiptData {
  saleNumber:    string
  soldAt:        Date
  items:         CartItem[]
  total:         number
  paymentMethod: PaymentMethod
  customerName:  string | null
  notes:         string | null
  businessName:  string
  businessPhone: string | null
}

// ── Payment method display label ──────────────────────────────────────────────
const PM_LABEL: Record<PaymentMethod, string> = {
  cash:          'Cash',
  telebirr:      'Telebirr',
  cbe_birr:      'CBE Birr',
  bank_transfer: 'Bank Transfer',
}

function fmtPrice(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

// ── Plain-text receipt (for share / clipboard) ────────────────────────────────
export function buildReceiptText(r: ReceiptData): string {
  const divider = '─'.repeat(32)
  const lines: string[] = [
    r.businessName,
    r.businessPhone ? `📞 ${r.businessPhone}` : '',
    divider,
    `Receipt: ${r.saleNumber}`,
    `Date:    ${fmtDate(r.soldAt)}`,
    r.customerName ? `Customer: ${r.customerName}` : '',
    divider,
    ...r.items.map(item =>
      `${item.product.name.padEnd(20)} ${String(item.quantity).padStart(2)}×  ${fmtPrice(item.product.selling_price * item.quantity)}`
    ),
    divider,
    `TOTAL:   ${fmtPrice(r.total)}`,
    `Paid via: ${PM_LABEL[r.paymentMethod]}`,
    r.notes ? `Note: ${r.notes}` : '',
    divider,
    'Thank you! 🙏',
    'Powered by Mela',
  ]
  return lines.filter(Boolean).join('\n')
}

// ── Visual receipt card ───────────────────────────────────────────────────────
export function ReceiptSheet({ receipt }: { receipt: ReceiptData }) {
  const [copied,  setCopied]  = useState(false)
  const [sharing, setSharing] = useState(false)

  const text = buildReceiptText(receipt)
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator

  async function handleShare() {
    setSharing(true)
    try {
      await navigator.share({ title: `Receipt ${receipt.saleNumber}`, text })
    } catch {
      // user cancelled or share not supported — fall through to copy
    }
    setSharing(false)
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard API not available
    }
  }

  function handlePrint() {
    printInvoice({
      invoiceNumber:  receipt.saleNumber,
      invoiceDate:    receipt.soldAt.toISOString(),
      paymentStatus:  'paid',
      paymentMethod:  PM_LABEL[receipt.paymentMethod] ?? receipt.paymentMethod,
      items:          receipt.items.map(i => ({
        name:      i.product.name,
        quantity:  i.quantity,
        unitPrice: i.product.selling_price,
        lineTotal: i.product.selling_price * i.quantity,
      })),
      subtotal:       receipt.total,
      total:          receipt.total,
      amountPaid:     receipt.total,
      notes:          receipt.notes,
      customerName:   receipt.customerName,
      businessName:   receipt.businessName,
      businessPhone:  receipt.businessPhone,
    })
  }

  return (
    <div className="flex flex-col gap-4">

      {/* Visual receipt card */}
      <div className="rounded-2xl border border-border bg-background font-mono text-xs overflow-hidden">

        {/* Business header */}
        <div className="bg-primary px-5 py-4 text-center text-white">
          <p className="text-base font-bold tracking-wide">{receipt.businessName}</p>
          {receipt.businessPhone && (
            <p className="mt-0.5 text-xs text-white/70">{receipt.businessPhone}</p>
          )}
        </div>

        <div className="px-5 py-4 space-y-3">
          {/* Meta */}
          <div className="flex justify-between text-secondary text-[11px]">
            <span>{receipt.saleNumber}</span>
            <span>{fmtDate(receipt.soldAt)}</span>
          </div>
          {receipt.customerName && (
            <div className="text-[11px] text-secondary">
              Customer: <span className="font-semibold text-text">{receipt.customerName}</span>
            </div>
          )}

          {/* Divider */}
          <div className="border-t border-dashed border-border" />

          {/* Items */}
          <div className="space-y-1.5">
            {receipt.items.map(item => (
              <div key={item.product.id} className="flex justify-between gap-2">
                <span className="truncate text-text">{item.product.name}</span>
                <div className="shrink-0 text-right text-secondary">
                  <span>{item.quantity}×</span>
                  <span className="ml-2 tabular-nums text-text font-semibold">
                    {fmtPrice(item.product.selling_price * item.quantity)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Divider */}
          <div className="border-t border-dashed border-border" />

          {/* Total */}
          <div className="flex justify-between text-sm font-bold text-text">
            <span>TOTAL</span>
            <span className="tabular-nums">{fmtPrice(receipt.total)}</span>
          </div>

          {/* Payment method */}
          <div className="flex justify-between text-[11px] text-secondary">
            <span>Payment</span>
            <span className="font-semibold text-text">{PM_LABEL[receipt.paymentMethod]}</span>
          </div>

          {/* Note */}
          {receipt.notes && (
            <div className="text-[11px] text-secondary">
              Note: <span className="text-text">{receipt.notes}</span>
            </div>
          )}

          {/* Divider */}
          <div className="border-t border-dashed border-border" />

          {/* Footer */}
          <p className="text-center text-[11px] text-muted">Thank you! · Powered by Mela</p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-2">
        {canShare && (
          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={sharing}
            className="flex items-center justify-center gap-2 rounded-xl border border-primary bg-primary px-4 py-3 text-sm font-semibold text-white transition-all active:scale-[0.97] hover:bg-primary-interactive disabled:opacity-60"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Share
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCopy()}
          className={[
            'flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-all active:scale-[0.97]',
            copied
              ? 'border-success bg-success-soft text-success'
              : 'border-border bg-surface text-text hover:border-primary/30',
            !canShare ? 'col-span-2' : '',
          ].join(' ')}
        >
          {copied
            ? <><Check className="h-4 w-4" aria-hidden="true" /> Copied!</>
            : <><Copy className="h-4 w-4" aria-hidden="true" /> Copy</>
          }
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-secondary transition-all active:scale-[0.97] hover:border-primary/30 hover:text-primary"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          Print / Save PDF
        </button>
      </div>

    </div>
  )
}
