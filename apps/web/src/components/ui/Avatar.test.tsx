import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Avatar } from './Avatar'

describe('inisial Avatar', () => {
  it.each([
    ['Ahmad Fauzi', 'AF'],
    ['H. Faiz Akbar', 'FA'],
    ['Bpk. Budiman', 'B'],
    ['Bpk Budiman', 'B'],
    ['H. M. Arif Alamsyah', 'AA'],
    ['H.M. Arif Alamsyah', 'AA'],
    ['Gus H. Naufal Zaini', 'NZ'],
    ['Ustadz Drs. Ir. Dr. Salim Harun', 'SH'],
    ['KH. Ibu Mbak Mas Hj. Ust. Ustaz Sari', 'S'],
    // "M." dipertahankan bila hanya tersisa satu kata lain
    ['M. Ridwan', 'MR'],
    ['H. M. Ridwan', 'MR'],
    // gelar sebagai bagian kata bukan gelar; hanya gelar di depan yang dilewati
    ['Hasan Irawan', 'HI'],
    // seluruhnya gelar: tidak boleh kosong
    ['H. Gus', 'HG'],
    ['Ibu', 'I'],
    ['   ', '?'],
  ])('%s -> %s', (name, expected) => {
    render(<Avatar name={name} />)
    expect(screen.getByRole('img')).toHaveTextContent(expected)
    expect(screen.getByRole('img').textContent).toBe(expected)
  })
})
