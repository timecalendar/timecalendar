import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { memo, useDeferredValue } from "react"
import { useTranslation } from "react-i18next"
import { useSchoolSearch } from "@/modules/school/business/useSchoolSearch"
import type { SchoolSummary } from "@/modules/school/types/school"
import { SchoolCardUI } from "./SchoolCardUI"
import { SchoolNotListedUI } from "./SchoolNotListedUI"
import { SchoolSearchFieldUI } from "./SchoolSearchFieldUI"
import { SchoolsEmptyStateUI } from "./SchoolsEmptyStateUI"

type SchoolsGridProps = {
  schools: SchoolSummary[]
}

const MemoSchoolCard = memo(SchoolCardUI)

/** The searchable school directory. */
export function SchoolsGrid({ schools }: SchoolsGridProps) {
  const { t } = useTranslation("school")
  const { searchTerm, setSearchTerm, resetSearch, filteredSchools } =
    useSchoolSearch(schools)
  const deferredSchools = useDeferredValue(filteredSchools)
  const cardCta = t("directory.card.cta")

  return (
    <Box component="section" sx={{ py: { xs: 8, md: 12 } }}>
      <Container maxWidth="lg">
        <Stack
          component="header"
          direction={{ xs: "column", md: "row" }}
          spacing={{ xs: 4, md: 6 }}
          sx={{
            alignItems: { xs: "stretch", md: "flex-end" },
            justifyContent: "space-between",
            mb: { xs: 6, md: 8 },
          }}
        >
          <Stack spacing={1} sx={{ maxWidth: 520 }}>
            <Typography
              variant="h2"
              component="h2"
              sx={{
                fontSize: { xs: "1.4rem", md: "1.65rem" },
                letterSpacing: "-0.02em",
              }}
            >
              {t("directory.title")}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("directory.listLabel", { count: deferredSchools.length })}
            </Typography>
          </Stack>
          <SchoolSearchFieldUI value={searchTerm} onChange={setSearchTerm} />
        </Stack>

        <Grid
          container
          spacing={3.5}
          role="list"
          aria-label={t("directory.listLabel", {
            count: deferredSchools.length,
          })}
        >
          {deferredSchools.map((school) => (
            <Grid
              key={school.id}
              size={{ xs: 12, sm: 6, lg: 4 }}
              role="listitem"
            >
              <MemoSchoolCard
                school={school}
                linkLabel={t("directory.card.linkLabel", {
                  school: school.name,
                })}
                ctaLabel={cardCta}
                logoAlt={t("directory.card.logoAlt", { school: school.name })}
              />
            </Grid>
          ))}
        </Grid>

        {deferredSchools.length === 0 && (
          <Box sx={{ mt: 6 }}>
            <SchoolsEmptyStateUI onReset={resetSearch} />
          </Box>
        )}

        <SchoolNotListedUI />
      </Container>
    </Box>
  )
}
