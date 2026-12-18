import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { NUMBERING_PREVIEW_DEBOUNCE_MS, useNumberingPreview } from './useNumberingPreview'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function capture() {
  const bodies: string[] = []
  server.use(
    http.post('/api/v1/organization/settings/numbering-preview', async ({ request }) => {
      const f = ((await request.json()) as { letter_number_format: string }).letter_number_format
      bodies.push(f)
      return HttpResponse.json({ data: { number: `001/${f}` } })
    }),
  )
  return bodies
}

describe('useNumberingPreview', () => {
  it('nilai awal langsung dipratinjau; perubahan menunggu 400 ms', async () => {
    const bodies = capture()
    let fmt = '{NOMOR:3}'
    const { result, rerender } = renderHookWithProviders(() => useNumberingPreview({ letter_number_format: fmt }))
    await waitFor(() => expect(result.current.data?.data.number).toBe('001/{NOMOR:3}'))
    fmt = '{NOMOR:4}'
    rerender()
    await sleep(NUMBERING_PREVIEW_DEBOUNCE_MS - 150)
    expect(bodies).toEqual(['{NOMOR:3}'])
    await waitFor(() => expect(result.current.data?.data.number).toBe('001/{NOMOR:4}'))
    expect(bodies).toEqual(['{NOMOR:3}', '{NOMOR:4}'])
  })

  it('perubahan beruntun dalam jeda: hanya nilai terakhir yang dikirim', async () => {
    const bodies = capture()
    let fmt = '{NOMOR}'
    const { result, rerender } = renderHookWithProviders(() => useNumberingPreview({ letter_number_format: fmt }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    fmt = '{NOMOR:2}'
    rerender()
    await sleep(250)
    fmt = '{NOMOR:4}'
    rerender()
    await sleep(250) // timer direset oleh perubahan kedua
    expect(bodies).toEqual(['{NOMOR}'])
    await waitFor(() => expect(result.current.data?.data.number).toBe('001/{NOMOR:4}'))
    expect(bodies).toEqual(['{NOMOR}', '{NOMOR:4}'])
  })
})
