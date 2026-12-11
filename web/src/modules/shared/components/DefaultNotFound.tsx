import SearchOffRounded from "@mui/icons-material/SearchOffRounded"
import Container from "@mui/material/Container"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@/design/components"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"
import { ButtonLink } from "@/modules/shared/components/RouterLink"

/** The 404 page, also used when a school page's slug matches no school. */
export function DefaultNotFound() {
  const { t } = useTranslation()
  return (
    <HomeLayout>
      <Container maxWidth="sm" sx={{ py: { xs: 12, md: 20 } }}>
        <EmptyState
          icon={<SearchOffRounded />}
          titleComponent="h1"
          title={t("notFound.title")}
          description={t("notFound.description")}
          action={
            <ButtonLink to="/" forward>
              {t("notFound.backHome")}
            </ButtonLink>
          }
        />
      </Container>
    </HomeLayout>
  )
}
