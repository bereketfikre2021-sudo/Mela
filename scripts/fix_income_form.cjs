const fs = require('fs')
const path = 'c:/Users/Bk/Documents/Mela/src/pages/OverviewPage.tsx'
let txt = fs.readFileSync(path, 'utf8')

const MARKER_END = '\n// ── Formatting helpers'
const startPos = txt.indexOf('// ── Inline income quick-form')

if (startPos < 0) { console.error('start marker not found'); process.exit(1) }
const endPos = txt.indexOf(MARKER_END)
if (endPos < 0) { console.error('end marker not found'); process.exit(1) }

const before = txt.substring(0, startPos)
const after   = txt.substring(endPos)

const newBlock = `// ── Income source icon map (Lucide, no emoji) ───────────────────────────
import type React from 'react'
type IncIconType = React.ComponentType<React.SVGProps<SVGSVGElement> & { strokeWidth?: string | number }>
const INCOME_SOURCE_ICONS: Record<IncomeSource, { icon: IncIconType; colour: string }> = {
  salary:            { icon: Briefcase as IncIconType,      colour: 'text-blue-600'   },
  freelance:         { icon: Wallet as IncIconType,         colour: 'text-purple-600' },
  business:          { icon: Building2 as IncIconType,      colour: 'text-indigo-600' },
  rental:            { icon: Home as IncIconType,           colour: 'text-green-600'  },
  investment:        { icon: TrendingUp as IncIconType,     colour: 'text-teal-600'   },
  gift:              { icon: Gift as IncIconType,           colour: 'text-pink-600'   },
  business_transfer: { icon: ArrowRightLeft as IncIconType, colour: 'text-primary'    },
  other:             { icon: Coins as IncIconType,          colour: 'text-gray-600'   },
}

function IncomeQuickForm({ onSubmit, onCancel, submitting }: {
  onSubmit:   (input: IncomeInput) => Promise<void>
  onCancel:   () => void
  submitting: boolean
}) {
  const { t }                         = useTranslation()
  const [amount,      setAmount]      = useState('')
  const [source,      setSource]      = useState<IncomeSource>('salary')
  const [note,        setNote]        = useState('')
  const [amountError, setAmountError] = useState('')

  async function submit() {
    const n = parseFloat(amount)
    if (!amount || isNaN(n) || n <= 0) { setAmountError(t('expenses.form.errors.invalidAmount')); return }
    await onSubmit({ source, amount: parseFloat(n.toFixed(2)), note: note.trim() || null, received_at: new Date().toISOString() })
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <label className="mb-1.5 block text-sm font-medium text-text">
          {t('income.amount')} <span className="ml-1 text-secondary">ETB</span>
        </label>
        <MoneyInput
          value={amount} onChange={v => { setAmount(v); setAmountError('') }}
          placeholder="0.00" autoFocus
          className={[
            'h-auto rounded-lg border bg-surface px-3 py-2.5 text-2xl font-semibold text-text',
            'placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30',
            amountError ? 'border-danger' : 'border-border',
          ].join(' ')}
        />
        {amountError && <p className="mt-1 text-xs text-danger">{amountError}</p>}
      </div>

      <Input
        label={\`\${t('expenses.quick.note')} (\${t('common.optional', 'optional')})\`}
        value={note} onChange={e => setNote(e.target.value)} maxLength={200}
        placeholder={t('income.notePlaceholder')}
      />

      <div>
        <p className="mb-2 text-sm font-medium text-text">{t('income.pickSource')}</p>
        <div className="flex flex-wrap gap-2">
          {INCOME_SOURCES.map(s => {
            const { icon: Icon, colour } = INCOME_SOURCE_ICONS[s]
            const active = source === s
            return (
              <button key={s} type="button" onClick={() => setSource(s)}
                className={[
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
                  active ? 'border-primary bg-primary text-white shadow-sm' : 'border-border bg-background text-secondary hover:border-primary/50 hover:text-text',
                ].join(' ')}>
                <Icon className={\`h-3.5 w-3.5 \${active ? 'text-white' : colour}\`} strokeWidth={2} aria-hidden="true" />
                {t(\`income.sources.\${s}\`)}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting} fullWidth>
          {t('common.cancel')}
        </Button>
        <Button loading={submitting} onClick={() => void submit()} fullWidth>
          {t('income.addIncome')}
        </Button>
      </div>
    </div>
  )
}
`

fs.writeFileSync(path, before + newBlock + after, 'utf8')
console.log('done, lines=' + (before + newBlock + after).split('\n').length)
