import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FilterChips } from '@/components/ui/FilterChips'
import { useIsLg } from '@/components/ui/useMediaQuery'
import { cn } from '@/lib/cn'
import { CATEGORY_LABEL, groupPositions, type Groupable, type PositionCategory } from '@/lib/groupPositions'
import './OrgTree.css'

type ChartNode<T> = Groupable<T>
/** `compact` = kartu selebar tetap untuk bagan desktop. */
type RenderCard<T> = (p: T, compact: boolean) => ReactNode

/** Anak sudah disaring dan diurutkan oleh `groupPositions`. */
function DesktopNode<T extends ChartNode<T>>({ p, renderCard }: { p: T; renderCard: RenderCard<T> }) {
  const kids = p.children ?? []
  return (
    <li className="org-h-node">
      {renderCard(p, true)}
      {kids.length > 0 && (
        <ul className="org-h-list">
          {kids.map((c) => (
            <DesktopNode key={c.id} p={c} renderCard={renderCard} />
          ))}
        </ul>
      )}
    </li>
  )
}

function DesktopTree<T extends ChartNode<T>>({
  roots,
  label,
  renderCard,
  dashed,
}: {
  roots: T[]
  label: string
  renderCard: RenderCard<T>
  dashed?: boolean
}) {
  return (
    <div className={cn('org-h mx-auto w-max', dashed && 'org-dashed')}>
      <ul className="org-h-list" aria-label={label}>
        {roots.map((p) => (
          <DesktopNode key={p.id} p={p} renderCard={renderCard} />
        ))}
      </ul>
    </div>
  )
}

const flatten = <T extends ChartNode<T>>(nodes: T[]): T[] =>
  nodes.flatMap((p) => [p, ...flatten(p.children ?? [])])

const CHIPS: { value: PositionCategory; label: string }[] = [
  { value: 'dewan', label: 'Dewan' },
  { value: 'harian', label: 'Harian' },
  { value: 'seksi', label: 'Seksi' },
]

function MobileList<T extends ChartNode<T>>({
  groups,
  grouped,
  filterable,
  renderCard,
}: {
  groups: Record<PositionCategory, T[]>
  grouped: boolean
  filterable?: boolean
  renderCard: RenderCard<T>
}) {
  const [filter, setFilter] = useState('')
  const active = grouped && filterable ? filter : ''
  const shown = CHIPS.map((c) => c.value).filter((k) =>
    active ? k === active : groups[k].length > 0,
  )
  return (
    <div className="space-y-5">
      {grouped && filterable && (
        <FilterChips options={CHIPS} value={active} onChange={setFilter} label="Saring kelompok" />
      )}
      {shown.map((k) => (
        <section key={k}>
          {grouped && <h2 className="mb-2 text-base font-bold">{CATEGORY_LABEL[k]}</h2>}
          {groups[k].length === 0 ? (
            <p className="text-sm text-muted">Belum ada jabatan di kelompok ini.</p>
          ) : (
            <ul className="space-y-2" aria-label={CATEGORY_LABEL[k]}>
              {flatten(groups[k]).map((p) => (
                <li key={p.id} className="flex">
                  {renderCard(p, false)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

/** Lebar satu kartu seksi (w-48) berikut jaraknya; sama dengan padding `.org-row > li`. */
const CELL_REM = 13

/**
 * Jumlah kartu seksi per baris. Saat membungkus dibuat genap, sehingga garis penghubung antarbaris
 * lewat di sela kartu, bukan di balik kartu tengah.
 */
function perRow(count: number, width: number) {
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const fit = Math.floor(width / (CELL_REM * rootPx))
  // lebar belum terukur (mis. jsdom): satu baris
  if (width <= 0 || count <= fit) return count
  return Math.max(2, fit - (fit % 2))
}

/** Baris seksi: garis atas tiap baris hanya dari tengah kartu pertama ke tengah kartu terakhir. */
function SeksiRow<T extends ChartNode<T>>({
  seksi,
  width,
  linked,
  renderCard,
}: {
  seksi: T[]
  width: number
  linked: boolean
  renderCard: RenderCard<T>
}) {
  const n = seksi.length
  const cols = perRow(n, width)
  const lastRow = Math.floor((n - 1) / cols)
  return (
    <ul
      className={cn('org-row', linked && 'org-row-linked')}
      style={{ width: `${cols * CELL_REM}rem` }}
      aria-label={CATEGORY_LABEL.seksi}
    >
      {seksi.map((p, i) => (
        <li
          key={p.id}
          className={cn(
            'flex',
            i % cols === 0 && 'org-row-start',
            (i % cols === cols - 1 || i === n - 1) && 'org-row-end',
          )}
        >
          {linked && i % cols === cols / 2 - 1 && Math.floor(i / cols) < lastRow && (
            <span aria-hidden className="org-trunk" />
          )}
          {renderCard(p, true)}
        </li>
      ))}
    </ul>
  )
}

/** Bagan `lg`: dewan, pengurus harian (berbingkai bila ada seksi), lalu baris seksi. */
function DesktopChart<T extends ChartNode<T>>({
  groups: { dewan, harian, seksi },
  renderCard,
}: {
  groups: Record<PositionCategory, T[]>
  renderCard: RenderCard<T>
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <>
      <div
        ref={scroller}
        className={cn(
          'overflow-x-auto rounded-lg border border-border bg-surface/50 p-4',
          dewan.length > 0 && 'org-legend',
        )}
      >
        {/* satu sumbu tengah untuk semua blok, juga saat pohon lebih lebar dari wadah */}
        <div className="mx-auto w-max min-w-full">
          {dewan.length > 0 && (
            <DesktopTree roots={dewan} label={CATEGORY_LABEL.dewan} renderCard={renderCard} dashed />
          )}
          {dewan.length > 0 && (harian.length > 0 || seksi.length > 0) && (
            <div aria-hidden className="org-link org-dashed" />
          )}
          {harian.length > 0 && (
            // bingkai: garis ke seksi berasal dari pimpinan harian, bukan dari kartu yang di tengah
            <div className={cn(seksi.length > 0 && 'org-frame')}>
              <DesktopTree roots={harian} label={CATEGORY_LABEL.harian} renderCard={renderCard} />
            </div>
          )}
          {harian.length > 0 && seksi.length > 0 && <div aria-hidden className="org-link" />}
          {seksi.length > 0 && (
            <SeksiRow
              seksi={seksi}
              width={width}
              linked={harian.length > 0}
              renderCard={renderCard}
            />
          )}
        </div>
      </div>
      {dewan.length > 0 && (
        <p className="mt-2 text-sm text-muted">Garis utuh: komando. Garis putus-putus: nasihat.</p>
      )}
    </>
  )
}

export interface OrgChartProps<T> {
  positions: T[]
  renderCard: RenderCard<T>
  /** Chip saring kelompok pada daftar ponsel. */
  filterable?: boolean
}

/** Susunan bagan: daftar berkelompok di ponsel, bagan hirarki (dewan, harian, seksi) di `lg`. */
export function OrgChart<T extends ChartNode<T>>({ positions, renderCard, filterable }: OrgChartProps<T>) {
  const isLg = useIsLg()
  const groups = groupPositions(positions)
  const { dewan, seksi } = groups
  if (!isLg) {
    return (
      <MobileList
        groups={groups}
        grouped={dewan.length > 0 || seksi.length > 0}
        filterable={filterable}
        renderCard={renderCard}
      />
    )
  }
  return <DesktopChart groups={groups} renderCard={renderCard} />
}
