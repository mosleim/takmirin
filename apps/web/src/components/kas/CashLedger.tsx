import { dayLabel } from '@/components/jadwal/datetime'
import { CashRow } from './CashRow'
import type { LedgerItem } from './types'

/** Buku kas dikelompokkan per hari (urutan sesuai data; hari baru dibuka tiap tanggal berganti). */
export function CashLedger({ items, onSelect }: { items: LedgerItem[]; onSelect?: (item: LedgerItem) => void }) {
  const groups: { date: string; rows: LedgerItem[] }[] = []
  for (const it of items) {
    const last = groups[groups.length - 1]
    if (last && last.date === it.occurred_on) last.rows.push(it)
    else groups.push({ date: it.occurred_on, rows: [it] })
  }
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <section key={g.date} aria-label={dayLabel(g.date)}>
          <h3 className="mb-1.5 px-1 text-sm font-bold text-muted">{dayLabel(g.date)}</h3>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
            {g.rows.map((r, i) => (
              <li key={r.id ?? `${g.date}-${i}`}>
                <CashRow item={r} onClick={onSelect && r.source !== 'donation' ? () => onSelect(r) : undefined} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
