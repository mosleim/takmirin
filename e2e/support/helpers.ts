import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, request, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'

export const BASE_URL = process.env.BASE_URL ?? 'http://web:5173'
export const PASSWORD = 'Password123!' // sandi seed dev (apps/api/cmd/seed)
export const ROLES = ['admin', 'ketua', 'sekretaris', 'bendahara', 'anggota'] as const
export type Role = (typeof ROLES)[number]
export const email = (role: Role) => `${role}@alhikmah.test`

/** Klien API ber-sesi: menyertakan X-CSRF-Token otomatis untuk method penulis. */
export class Api {
  constructor(readonly ctx: APIRequestContext) {}

  async csrf(): Promise<string> {
    const st = await this.ctx.storageState()
    return st.cookies.find((c) => c.name === 'csrf_token')?.value ?? ''
  }
  private async headers(extra?: Record<string, string>) {
    return { 'X-CSRF-Token': await this.csrf(), ...extra }
  }
  get(path: string, params?: Record<string, string | number | boolean>) {
    return this.ctx.get(`/api/v1${path}`, { params })
  }
  async post(path: string, data?: unknown) {
    return this.ctx.post(`/api/v1${path}`, { data, headers: await this.headers() })
  }
  async put(path: string, data?: unknown) {
    return this.ctx.put(`/api/v1${path}`, { data, headers: await this.headers() })
  }
  async patch(path: string, data?: unknown) {
    return this.ctx.patch(`/api/v1${path}`, { data, headers: await this.headers() })
  }
  async del(path: string) {
    return this.ctx.delete(`/api/v1${path}`, { headers: await this.headers() })
  }
  async upload(method: 'POST' | 'PUT', path: string, file: { name: string; mimeType: string; buffer: Buffer }, fields: Record<string, string> = {}) {
    return this.ctx.fetch(`/api/v1${path}`, {
      method,
      multipart: { ...fields, file },
      headers: await this.headers(),
    })
  }
  /** Ambil `data` dari respons sukses; gagalkan tes dengan badan respons bila status bukan 2xx. */
  async ok<T = any>(res: APIResponse | Promise<APIResponse>): Promise<T> {
    const r = await res
    const txt = await r.text()
    expect(r.ok(), `${r.status()} ${r.url()} -> ${txt}`).toBeTruthy()
    return (txt ? JSON.parse(txt).data : undefined) as T
  }
  dispose() {
    return this.ctx.dispose()
  }
}

export async function apiAs(role: Role): Promise<Api> {
  const ctx = await request.newContext({ baseURL: BASE_URL })
  const res = await ctx.post('/api/v1/auth/login', { data: { email: email(role), password: PASSWORD } })
  expect(res.ok(), `login ${role}: ${res.status()} ${await res.text()}`).toBeTruthy()
  return new Api(ctx)
}

/** Login lewat API ke konteks browser milik `page` (cookie dipakai halaman). */
export async function loginPage(page: Page, role: Role) {
  const res = await page.context().request.post('/api/v1/auth/login', {
    data: { email: email(role), password: PASSWORD },
  })
  expect(res.ok(), `login ${role}: ${res.status()}`).toBeTruthy()
}

/** PNG 1x1 valid (lampiran foto uji). */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

export const uniq = (p: string) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

export async function waitForStack() {
  const ctx = await request.newContext({ baseURL: BASE_URL })
  for (let i = 0; i < 150; i++) {
    try {
      const r = await ctx.get('/api/v1/health')
      if (r.ok()) {
        await ctx.dispose()
        return
      }
    } catch {
      /* belum siap */
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error('stack tidak siap')
}

/** Tanggal hari ini (YYYY-MM-DD) di zona org (Asia/Jakarta); offset hari opsional. */
export function ymd(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000)
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export const ORG_B = {
  member: 'b0b0b0b0-0000-4000-8000-0000000000b1',
  letterIn: 'b0b0b0b0-0000-4000-8000-0000000000c1',
}

/** Simpan PDF hasil unduhan sebagai artefak (diperiksa teksnya oleh e2e/check-pdfs.sh). */
export function savePdf(name: string, body: Buffer, mustContain: string[] = []) {
  mkdirSync('e2e/artifacts/pdf', { recursive: true })
  writeFileSync(`e2e/artifacts/pdf/${name}.pdf`, body)
  // satu string per baris; e2e/check-pdfs.sh memeriksa teks PDF (pdftotext) memuat tiap baris
  writeFileSync(`e2e/artifacts/pdf/${name}.expect.txt`, mustContain.join('\n') + (mustContain.length ? '\n' : ''))
  expect(body.subarray(0, 5).toString()).toBe('%PDF-')
}

/** Pemetaan user_id per role dari kandidat penandatangan (butuh documents:write). */
export async function userIds(sek: Api): Promise<Record<string, string>> {
  const rows = await sek.ok<{ user_id: string; role: string }[]>(sek.get('/signers/candidates'))
  return Object.fromEntries(rows.map((r) => [r.role, r.user_id]))
}
