import { describe, expect, it } from 'vitest'
import { groupPositions, type PositionCategory } from './groupPositions'

type Node = { id: string; category: PositionCategory; sort_order: number; children?: Node[] }
const n = (id: string, category: PositionCategory, sort_order = 0, children: Node[] = []): Node => ({
  id, category, sort_order, children,
})
/** Bentuk ringkas: "a(b,c)". */
const shape = (nodes: Node[]): string =>
  nodes.map((x) => (x.children?.length ? `${x.id}(${shape(x.children)})` : x.id)).join(',')
const ids = (nodes: Node[]): string[] => nodes.flatMap((x) => [x.id, ...ids(x.children ?? [])])

describe('groupPositions', () => {
  const tree = [
    n('ketua', 'harian', 1, [
      n('seksi-b', 'seksi', 5, [n('sub-seksi', 'seksi', 0), n('staf', 'harian', 9)]),
      n('wakil', 'harian', 1, [n('bendahara', 'harian', 2), n('sekretaris', 'harian', 1)]),
    ]),
    n('pelindung', 'dewan', 0, [n('pembina', 'dewan', 2), n('imam', 'harian', 0), n('pengawas', 'dewan', 1)]),
    n('seksi-a', 'seksi', 3),
  ]
  const out = groupPositions(tree)

  it('memisahkan tiga kelompok; anak beda kelompok menjadi akar; seksi datar; urut sort_order', () => {
    expect(shape(out.dewan)).toBe('pelindung(pengawas,pembina)')
    expect(shape(out.harian)).toBe('imam,ketua(wakil(sekretaris,bendahara)),staf')
    expect(shape(out.seksi)).toBe('sub-seksi,seksi-a,seksi-b')
  })

  it('tidak ada id yang hilang atau ganda, dan masukan tidak diubah', () => {
    const all = [...ids(out.dewan), ...ids(out.harian), ...ids(out.seksi)]
    expect(all.sort()).toEqual(ids(tree).sort())
    expect(shape(tree)).toBe('ketua(seksi-b(sub-seksi,staf),wakil(bendahara,sekretaris)),pelindung(pembina,imam,pengawas),seksi-a')
  })

  it('semua harian: pohon sama dengan masukan', () => {
    const only = [n('ketua', 'harian', 0, [n('sekretaris', 'harian', 0), n('bendahara', 'harian', 1)])]
    expect(groupPositions(only)).toEqual({ dewan: [], seksi: [], harian: [n('ketua', 'harian', 0, [n('sekretaris', 'harian', 0), n('bendahara', 'harian', 1)])] })
  })
})
