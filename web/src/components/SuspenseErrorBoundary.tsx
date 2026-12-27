import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import CircularProgress from "@mui/material/CircularProgress"
import { type QueryKey, useQueryClient } from "@tanstack/react-query"
import { type ReactNode, Suspense } from "react"
import { ErrorBoundary } from "react-error-boundary"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@timecalendar/design/components"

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
  /** The only queries that a retry resets. Without it: all of them. */
  retryQueryKey?: QueryKey
}

/**
 * Suspense plus an error boundary for a page or a long-lived layout. Loading
 * shows `fallback`; a thrown error (a failed `useSuspenseQuery`, a render bug)
 * shows a retry state. Retrying resets the React Query cache so the failed
 * queries fetch again instead of rethrowing their cached error.
 */
export const SuspenseErrorBoundary = ({
  children,
  fallback,
  errorTitle,
  errorDescription,
  resetKeys,
  retryQueryKey,
}: SuspenseErrorBoundaryProps) => {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  return (
    <ErrorBoundary
      resetKeys={resetKeys}
      onReset={() => {
        void queryClient.resetQueries({ queryKey: retryQueryKey })
      }}
      fallbackRender={({ resetErrorBoundary }) => (
        <EmptyState
          size="compact"
          icon={<ErrorOutlineRounded />}
          title={errorTitle ?? t("error.title")}
          description={errorDescription ?? t("error.contentDescription")}
          action={
            <Button variant="contained" onClick={resetErrorBoundary}>
              {t("actions.retry")}
            </Button>
          }
        />
      )}
    >
      <Suspense
        fallback={
          fallback ?? (
            <Box
              role="status"
              aria-label={t("loading.label")}
              sx={{
                display: "flex",
                justifyContent: "center",
                paddingBlock: 6,
              }}
            >
              <CircularProgress size={32} />
            </Box>
          )
        }
      >
        {children}
      </Suspense>
    </ErrorBoundary>
  )
}
