import { webcrypto } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { sha256Hex } from './sha256'

// jsdom tidak selalu menyediakan crypto.subtle: pakai polyfill Node.
beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
  }
})

const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

describe('sha256Hex', () => {
  it('menghitung hash string kosong dan "abc" dari Uint8Array', async () => {
    expect(await sha256Hex(new Uint8Array())).toBe(EMPTY)
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(ABC)
  })
  it('menerima ArrayBuffer dan subarray (offset diperhatikan)', async () => {
    const bytes = new TextEncoder().encode('xxabcxx')
    expect(await sha256Hex(bytes.subarray(2, 5))).toBe(ABC)
    expect(await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe(ABC)
  })
  it('menerima Blob', async () => {
    const blob = new Blob(['abc'])
    // jsdom Blob mungkin tanpa arrayBuffer(); lengkapi bila perlu
    if (!blob.arrayBuffer) {
      Object.defineProperty(blob, 'arrayBuffer', {
        value: async () => new TextEncoder().encode('abc').buffer,
      })
    }
    expect(await sha256Hex(blob)).toBe(ABC)
  })
})
