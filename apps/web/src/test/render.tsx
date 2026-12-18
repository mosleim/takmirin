import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import type { RouteObject } from 'react-router'

export function newQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  })
}

/** Render komponen dalam QueryClientProvider + MemoryRouter. */
export function renderWithProviders(
  ui: ReactElement,
  { route = '/', client = newQueryClient() } = {},
) {
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </QueryClientProvider>,
    ),
  }
}

/** Render rute data-router (loader aktif) dalam QueryClientProvider. */
export function renderRoutes(
  routes: RouteObject[],
  { route = '/', client = newQueryClient() } = {},
) {
  const router = createMemoryRouter(routes, { initialEntries: [route] })
  return {
    client,
    router,
    ...render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  }
}

export function renderHookWithProviders<T>(
  hook: () => T,
  { route = '/', client = newQueryClient() } = {},
) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
  return { client, ...renderHook(hook, { wrapper }) }
}
