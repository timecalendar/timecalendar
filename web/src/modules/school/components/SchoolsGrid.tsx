import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import InputAdornment from "@mui/material/InputAdornment"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { visuallyHidden } from "@mui/utils"
import type { SchoolForList } from "@timecalendar/api-client"
import Fuse from "fuse.js"
import { useMemo, useState } from "react"
import { EmptyState, PageHeader, SurfaceCard } from "@/design/components"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { SchoolCardLink } from "./SchoolCardLink"

type SchoolsGridProps = {
  schools: SchoolForList[]
}

function SchoolLogo({ school }: { school: SchoolForList }) {
  return (
    <Box
      sx={{
        width: 80,
        height: 80,
        mx: "auto",
        borderRadius: "16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        backgroundColor: "#FFFFFF",
        border: 1,
        borderColor: "border.default",
      }}
    >
      {school.imageUrl ? (
        <img
          src={school.imageUrl}
          alt={`Logo de ${school.name}`}
          loading="lazy"
          width={80}
          height={80}
          style={{ width: 80, height: 80, objectFit: "contain" }}
        />
      ) : (
        <SchoolRounded aria-hidden sx={{ fontSize: 40, color: "#64625D" }} />
      )}
    </Box>
  )
}

export function SchoolsGrid({ schools }: SchoolsGridProps) {
  const [searchTerm, setSearchTerm] = useState("")

  // Fuzzy search on the name first, the URL slug second.
  const fuse = useMemo(
    () =>
      new Fuse(schools, {
        keys: [
          { name: "name", weight: 0.7 },
          { name: "seoUrl", weight: 0.3 },
        ],
        threshold: 0.3,
        includeScore: true,
        minMatchCharLength: 2,
      }),
    [schools],
  )

  const filteredSchools = useMemo(() => {
    if (!searchTerm.trim()) return schools
    return fuse.search(searchTerm).map((result) => result.item)
  }, [schools, searchTerm, fuse])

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
            title="Toutes les universités et écoles"
            description="Trouvez votre université parmi plus de 100 établissements d'enseignement supérieur français et accédez facilement à votre emploi du temps personnalisé."
          />
          <Box sx={{ width: "100%", maxWidth: 480 }}>
            <Box component="label" htmlFor="school-search" sx={visuallyHidden}>
              Rechercher un établissement d&apos;enseignement supérieur
            </Box>
            <TextField
              id="school-search"
              type="search"
              placeholder="Rechercher un établissement..."
              fullWidth
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              slotProps={{
                htmlInput: {
                  "aria-label": "Rechercher parmi les universités et écoles",
                },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRounded aria-hidden />
                    </InputAdornment>
                  ),
                  sx: (theme) => ({
                    minHeight: 56,
                    fontSize: "1.0625rem",
                    borderRadius: `${theme.design.radius.lg}px`,
                    boxShadow: (theme.vars ?? theme).palette.elevation.sm,
                  }),
                },
              }}
            />
          </Box>
        </Stack>

        <Grid
          container
          spacing={6}
          role="list"
          aria-label={`Liste de ${filteredSchools.length} établissements d'enseignement supérieur`}
        >
          {filteredSchools.map((school) => (
            <Grid
              key={school.id}
              size={{ xs: 12, sm: 6, md: 4 }}
              role="listitem"
            >
              <SchoolCardLink
                seoUrl={school.seoUrl}
                label={`Voir l'emploi du temps de ${school.name}`}
              >
                <SurfaceCard interactive padding="lg" component="article">
                  <Stack
                    spacing={5}
                    sx={{
                      alignItems: "center",
                      textAlign: "center",
                      height: "100%",
                    }}
                  >
                    <SchoolLogo school={school} />
                    <Typography
                      variant="title"
                      component="h3"
                      sx={{ flexGrow: 1 }}
                    >
                      {school.name}
                    </Typography>
                    <Button
                      component="span"
                      variant="soft"
                      fullWidth
                      endIcon={<ChevronRightRounded />}
                      tabIndex={-1}
                    >
                      Voir l&apos;emploi du temps
                    </Button>
                  </Stack>
                </SurfaceCard>
              </SchoolCardLink>
            </Grid>
          ))}
        </Grid>

        {filteredSchools.length === 0 && (
          <Box role="status" aria-live="polite">
            <EmptyState
              icon={<SchoolRounded />}
              title="Aucun établissement trouvé"
              titleComponent="h3"
              description={
                <>
                  Essayez de modifier votre recherche ou{" "}
                  <Button
                    variant="text"
                    onClick={() => setSearchTerm("")}
                    aria-label="Réinitialiser la recherche pour voir tous les établissements"
                    sx={{
                      minHeight: 0,
                      p: 0,
                      color: "accent.fg",
                      verticalAlign: "baseline",
                      "&:hover": {
                        backgroundColor: "transparent",
                        textDecoration: "underline",
                      },
                    }}
                  >
                    voir tous les établissements
                  </Button>
                </>
              }
            />
          </Box>
        )}

        <Box component="aside" sx={{ mt: { xs: 14, md: 20 } }}>
          <SurfaceCard tone="sunken" padding="lg">
            <Stack
              spacing={5}
              sx={{ alignItems: "center", textAlign: "center" }}
            >
              <Typography variant="h2" component="h3">
                Votre établissement n&apos;est pas listé ?
              </Typography>
              <Typography sx={{ color: "text.secondary", maxWidth: 640 }}>
                Pas de problème ! TimeCalendar fonctionne avec la plupart des
                établissements qui permettent l&apos;export iCal. Vous pouvez
                importer votre emploi du temps directement depuis votre système
                scolaire.
              </Typography>
              <Stack
                direction="row"
                spacing={2}
                useFlexGap
                sx={{ flexWrap: "wrap", justifyContent: "center" }}
              >
                <AppCTAs />
              </Stack>
            </Stack>
          </SurfaceCard>
        </Box>
      </Container>
    </Box>
  )
}
