import SearchOffRounded from "@mui/icons-material/SearchOffRounded"
import Container from "@mui/material/Container"
import { EmptyState } from "@/design/components"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"
import { ButtonLink } from "@/modules/shared/components/RouterLink"

/** The 404 page, also used when a school page's slug matches no school. */
export function DefaultNotFound() {
  return (
    <HomeLayout>
      <Container maxWidth="sm" sx={{ py: { xs: 12, md: 20 } }}>
        <EmptyState
          icon={<SearchOffRounded />}
          titleComponent="h1"
          title="Page introuvable"
          description="La page que vous cherchez n’existe pas ou a été déplacée."
          action={
            <ButtonLink to="/" forward>
              Retour à l’accueil
            </ButtonLink>
          }
        />
      </Container>
    </HomeLayout>
  )
}
