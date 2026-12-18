// Pengganti `virtual:pwa-register/react` di vitest. Tes yang butuh perilaku tertentu memakai vi.mock.
export function useRegisterSW() {
  return {
    needRefresh: [false, () => undefined] as const,
    offlineReady: [false, () => undefined] as const,
    updateServiceWorker: () => Promise.resolve(),
  }
}
