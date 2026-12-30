import { ThemeProvider } from "@mui/material/styles"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import { type RenderOptions, act, render } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { I18nextProvider } from "react-i18next"
import { theme } from "@timecalendar/design/theme"
import { i18n } from "@/lib/i18n"
import { registerAllLocales } from "./allLocales"

// Re-registers catalogs after `vi.resetModules()` creates a fresh i18n instance.
registerAllLocales(i18n)

/** A QueryClient for one test: no retries, so a failing request fails fast. */
export const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

export type RenderWithProvidersOptions = Omit<RenderOptions, "wrapper"> & {
  /** Defaults to a fresh `createTestQueryClient()`. */
  queryClient?: QueryClient
  /**
   * Mounts `ui` inside an in-memory TanStack Router at this URL, so `Link`,
   * `useNavigate` and `useRouterState` work. The router renders
   * asynchronously: query the result with `findBy*`.
   */
  route?: string
}

const withRouter = (ui: ReactElement, route: string) => {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => ui }),
    history: createMemoryHistory({ initialEntries: [route] }),
  })
  return <RouterProvider router={router} />
}

/**
 * `render` from Testing Library inside the app's providers: the French i18next
 * instance, the MUI theme (light scheme, no storage) and a React Query client. Returns the query client next
 * to the usual render result so a test can seed or inspect the cache.
 *
 * A tree that suspends on mount (`useSuspenseQuery`, `use`) needs
 * `renderWithProvidersAsync` instead, or React never retries it once the data
 * arrives.
 */
export const renderWithProviders = (
  ui: ReactElement,
  {
    queryClient = createTestQueryClient(),
    route,
    ...options
  }: RenderWithProvidersOptions = {},
) => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={theme} defaultMode="light" storageManager={null}>
          {children}
        </ThemeProvider>
      </QueryClientProvider>
    </I18nextProvider>
  )

  const content = route === undefined ? ui : withRouter(ui, route)
  return { ...render(content, { wrapper, ...options }), queryClient }
}

/**
 * `renderWithProviders` inside an awaited `act`, for a tree that suspends on
 * mount. Resolves once the first render (usually the Suspense fallback) has
 * committed.
 */
export const renderWithProvidersAsync = (
  ui: ReactElement,
  options?: RenderWithProvidersOptions,
) => act(() => Promise.resolve(renderWithProviders(ui, options)))
