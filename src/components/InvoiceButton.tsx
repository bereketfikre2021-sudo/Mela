/**
 * InvoiceButton — one-tap "Print / Save PDF" for a sale.
 *
 * Drop it anywhere a SaleWithItems is available.
 * It resolves the payment method label itself and calls printInvoice().
 */
import { FileText } from 'lucide-react'
import { printInvoice } from '../lib/printInvoice'
import type { SaleWithItems } from '../modules/retail/types'

const PM_LABEL: Record<string, string> = {
  cash:          'Cash',
  telebirr:      'Telebirr',
  cbe_birr:      'CBE Birr',
  bank_transfer: 'Bank Transfer',
}

interface Props {
  sale:          SaleWithItems
  businessName:  string
  businessPhone: string | null
  /** Optional: shown under business name, e.g. "Retail" */
  businessType?: string | null
  size?:         'sm' | 'md'
  variant?:      'outline' | 'ghost'
}

export function InvoiceButton({
  sale,
  businessName,
  businessPhone,
  businessType,
  size = 'md',
  variant = 'outline',
}: Props) {
  function handlePrint() {
    const isPending = sale.payment_status === 'pending' || sale.payment_status === 'partial'

    printInvoice({
      invoiceNumber:  sale.sale_number,
      invoiceDate:    sale.sold_at,
      dueDate:        isPending ? null : null,  // extend later if due-date feature added
      paymentStatus:  sale.payment_status as 'paid' | 'partial' | 'pending' | 'cancelled',
      paymentMethod:  PM_LABEL[sale.payment_method] ?? sale.payment_method,
      items:          sale.sale_items.map(i => ({
        name:      i.product_name,
        quantity:  i.quantity,
        unitPrice: i.unit_price,
        lineTotal: i.line_total,
      })),
      subtotal:       sale.subtotal ?? sale.total,
      total:          sale.total,
      amountPaid:     sale.amount_paid ?? 0,
      notes:          sale.notes,
      customerName:   sale.customer_name,
      businessName,
      businessPhone,
      businessType,
    })
  }

  const sizeClass = size === 'sm'
    ? 'px-3 py-1.5 text-xs'
    : 'px-4 py-2 text-sm'

  const variantClass = variant === 'ghost'
    ? 'border-transparent text-secondary hover:text-primary hover:bg-primary-soft'
    : 'border-border text-secondary hover:border-primary/40 hover:text-primary'

  return (
    <button
      type="button"
      onClick={handlePrint}
      className={[
        'inline-flex items-center gap-1.5 rounded-xl border font-semibold transition-all',
        'active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        sizeClass,
        variantClass,
      ].join(' ')}
      title="Print invoice / Save PDF"
    >
      <FileText className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
      Invoice
    </button>
  )
}
