import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { PageHeader } from "@timecalendar/design/components"
import { useSchoolSearch } from "@/modules/school/business/useSchoolSearch"
import type { SchoolSummary } from "@/modules/school/types/school"
import { SchoolCardUI } from "./SchoolCardUI"
import { SchoolNotListedUI } from "./SchoolNotListedUI"
import { SchoolSearchFieldUI } from "./SchoolSearchFieldUI"
import { SchoolsEmptyStateUI } from "./SchoolsEmptyStateUI"

type SchoolsGridProps = {
  schools: SchoolSummary[]
}

/** The searchable school directory. */
export function SchoolsGrid({ schools }: SchoolsGridProps) {
  const { t } = useTranslation("school")
  const { searchTerm, setSearchTerm, resetSearch, filteredSchools } =
    useSchoolSearch(schools)

  return (
    <Box component="section" sx={{ py: { xs: 14, md: 20 } }}>
      <Container maxWidth="lg">
        <Stack
          component="header"
          spacing={8}
          sx={{ alignItems: "center", mb: { xs: 10, md: 14 } }}
        >
          <PageHeader
            size="h2"
            titleComponent="h2"
            align="center"
            title={t("directory.title")}
            description={t("directory.description")}
          />
          <SchoolSearchFieldUI value={searchTerm} onChange={setSearchTerm} />
        </Stack>

        <Grid
          container
          spacing={6}
          role="list"
          aria-label={t("directory.listLabel", {
            count: filteredSchools.length,
          })}
        >
          {filteredSchools.map((school) => (
            <Grid
              key={school.id}
              size={{ xs: 12, sm: 6, md: 4 }}
              role="listitem"
            >
              <SchoolCardUI school={school} />
            </Grid>
          ))}
        </Grid>

        {filteredSchools.length === 0 && (
          <SchoolsEmptyStateUI onReset={resetSearch} />
        )}

        <SchoolNotListedUI />
      </Container>
    </Box>
  )
}
