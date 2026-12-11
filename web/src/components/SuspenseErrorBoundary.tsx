import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import CircularProgress from "@mui/material/CircularProgress"
import { useQueryClient } from "@tanstack/react-query"
import { type ReactNode, Suspense } from "react"
import { ErrorBoundary } from "react-error-boundary"
import { EmptyState } from "@/design/components"

export type SuspenseErrorBoundaryProps = {
  children: ReactNode
  /** Shown while a child suspends. Defaults to a centered spinner. */
  fallback?: ReactNode
  /** Heading of the error state. */
  errorTitle?: string
  /** Body of the error state. */
  errorDescription?: ReactNode
  /** Values that, when changed, clear a caught error (e.g. a route param). */
  resetKeys?: unknown[]
}

const defaultLoadingFallback = (
  <Box
    role="status"
    aria-label="Chargement"
    sx={{ display: "flex", justifyContent: "center", paddingBlock: 6 }}
  >
    <CircularProgress size={32} />
  </Box>
)

/**
 * Suspense plus an error boundary for a page or a long-lived layout. Loading
 * shows `fallback`; a thrown error (a failed `useSuspenseQuery`, a render bug)
 * shows a retry state. Retrying resets the React Query cache so the failed
 * queries fetch again instead of rethrowing their cached error.
 */
export const SuspenseErrorBoundary = ({
  children,
  fallback = defaultLoadingFallback,
  errorTitle = "Une erreur est survenue",
  errorDescription = "Ce contenu n’a pas pu être chargé. Réessayez dans quelques instants.",
  resetKeys,
}: SuspenseErrorBoundaryProps) => {
  const queryClient = useQueryClient()

  return (
    <ErrorBoundary
      resetKeys={resetKeys}
      onReset={() => {
        void queryClient.resetQueries()
      }}
      fallbackRender={({ resetErrorBoundary }) => (
        <EmptyState
          size="compact"
          icon={<ErrorOutlineRounded />}
          title={errorTitle}
          description={errorDescription}
          action={
            <Button variant="contained" onClick={resetErrorBoundary}>
              Réessayer
            </Button>
          }
        />
      )}
    >
      <Suspense fallback={fallback}>{children}</Suspense>
    </ErrorBoundary>
  )
}
