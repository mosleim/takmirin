// @vitest-environment node
import viteConfig from '../vite.config'

const build = () => (viteConfig as (env: { command: string; mode: string }) => unknown)({ command: 'build', mode: 'production' })

afterEach(() => {
  vi.unstubAllEnvs()
})

it('build produksi gagal bila VITE_BASE_DOMAIN kosong', () => {
  vi.stubEnv('VITE_BASE_DOMAIN', '  ')
  expect(build).toThrow('VITE_BASE_DOMAIN wajib diisi')
})

it('VITE_API_BASE kosong sah: API di origin yang sama', () => {
  vi.stubEnv('VITE_API_BASE', '')
  expect(build).not.toThrow()
})
