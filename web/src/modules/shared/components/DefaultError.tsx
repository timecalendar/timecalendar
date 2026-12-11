import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import Button from "@mui/material/Button"
import Container from "@mui/material/Container"
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@/design/components"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"

/** Shown when a loader fails (the backend is down, a request times out). */
export function DefaultError({ reset }: ErrorComponentProps) {
  const { t } = useTranslation()
  const router = useRouter()
  return (
    <HomeLayout>
      <Container maxWidth="sm" sx={{ py: { xs: 12, md: 20 } }}>
        <EmptyState
          icon={<ErrorOutlineRounded />}
          titleComponent="h1"
          title={t("error.title")}
          description={t("error.pageDescription")}
          action={
            <Button
              variant="contained"
              onClick={() => {
                reset()
                void router.invalidate()
              }}
            >
              {t("actions.retry")}
            </Button>
          }
        />
      </Container>
    </HomeLayout>
  )
}
