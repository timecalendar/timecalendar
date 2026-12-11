import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import Button from "@mui/material/Button"
import Container from "@mui/material/Container"
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router"
import { EmptyState } from "@/design/components"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"

/** Shown when a loader fails (the backend is down, a request times out). */
export function DefaultError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <HomeLayout>
      <Container maxWidth="sm" sx={{ py: { xs: 12, md: 20 } }}>
        <EmptyState
          icon={<ErrorOutlineRounded />}
          titleComponent="h1"
          title="Une erreur est survenue"
          description="Nous n’avons pas pu charger cette page. Réessayez dans quelques instants."
          action={
            <Button
              variant="contained"
              onClick={() => {
                reset()
                void router.invalidate()
              }}
            >
              Réessayer
            </Button>
          }
        />
      </Container>
    </HomeLayout>
  )
}
