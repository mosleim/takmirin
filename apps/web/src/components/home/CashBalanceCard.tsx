import { Link } from 'react-router'
import { Wallet } from 'lucide-react'
import { rupiah } from '@/components/kas/money'
import { useCan } from '@/hooks/useCan'

/** Saldo kas; hanya dirender bila `cash_balance` ada di respons. */
export function CashBalanceCard({ balance }: { balance: number }) {
  const canOpen = useCan('kas:read')
  const body = (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-text">
        <Wallet aria-hidden className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold tracking-wide text-muted uppercase">Saldo kas</span>
        <span className="block truncate text-2xl font-bold tracking-tight tabular" data-testid="home-cash-balance">
          {rupiah(balance)}
        </span>
      </span>
    </>
  )
  const cls = 'mb-4 flex min-h-20 break-inside-avoid items-center gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm'
  return canOpen ? (
    <Link to="/kas" aria-label={`Saldo kas ${rupiah(balance)}, buka kas`} className={`${cls} hover:bg-primary-soft`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}
