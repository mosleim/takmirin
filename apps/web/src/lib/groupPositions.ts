export type PositionCategory = 'dewan' | 'harian' | 'seksi'

export const CATEGORY_LABEL: Record<PositionCategory, string> = {
  dewan: 'Dewan',
  harian: 'Pengurus harian',
  seksi: 'Seksi',
}

export type Groupable<T> = { id: string; category: PositionCategory; sort_order: number; children?: T[] }

/**
 * Membagi pohon jabatan menjadi tiga kelompok tanpa mengubah masukan.
 * `dewan` dan `harian` berupa pohon (anak hanya sekelompok; yang induknya beda kelompok menjadi akar),
 * `seksi` datar. Semua urut `sort_order`.
 */
export function groupPositions<T extends Groupable<T>>(tree: T[]): Record<PositionCategory, T[]> {
  const out: Record<PositionCategory, T[]> = { dewan: [], harian: [], seksi: [] }
  const byOrder = (a: T, b: T) => a.sort_order - b.sort_order
  const visit = (nodes: T[], parent?: { category: PositionCategory; children: T[] }) => {
    for (const n of [...nodes].sort(byOrder)) {
      // respons publik lama di cache service worker belum punya `category`
      const category = n.category ?? 'harian'
      const copy = { ...n, category, children: [] as T[] }
      if (category !== 'seksi' && parent?.category === category) parent.children.push(copy)
      else out[category].push(copy)
      visit(n.children ?? [], copy)
    }
  }
  visit(tree)
  for (const group of Object.values(out)) group.sort(byOrder)
  return out
}
