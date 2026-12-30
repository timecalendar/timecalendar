import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { memo, useDeferredValue, useEffect, useRef, useState } from "react"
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

const INITIAL_RICH_CARDS = 48
const CARD_BATCH_SIZE = 48
const MemoSchoolCard = memo(SchoolCardUI)

const cardItemSx = {
  contentVisibility: "auto",
  containIntrinsicSize: "auto 96px",
} as const

const deferredLinkStyle = {
  display: "flex",
  alignItems: "center",
  minHeight: 88,
  padding: "16px 20px",
  borderRadius: "12px",
  border: "1px solid var(--mui-palette-divider)",
  textDecoration: "none",
  color: "inherit",
  fontWeight: 600,
  fontSize: "0.975rem",
} as const

/** The searchable school directory. */
export function SchoolsGrid({ schools }: SchoolsGridProps) {
  const { t } = useTranslation("school")
  const { searchTerm, setSearchTerm, resetSearch, filteredSchools } =
    useSchoolSearch(schools)
  const deferredSchools = useDeferredValue(filteredSchools)
  const [prevSchools, setPrevSchools] = useState(deferredSchools)
  const [richCount, setRichCount] = useState(INITIAL_RICH_CARDS)
  if (prevSchools !== deferredSchools) {
    setPrevSchools(deferredSchools)
    setRichCount(INITIAL_RICH_CARDS)
  }
  const sentinelRef = useRef<HTMLDivElement>(null)
  const hasDeferredCards = deferredSchools.length > richCount

  useEffect(() => {
    if (!hasDeferredCards) return
    const sentinel = sentinelRef.current
    if (!sentinel || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRichCount((current) =>
            Math.min(deferredSchools.length, current + CARD_BATCH_SIZE),
          )
        }
      },
      { rootMargin: "400px" },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasDeferredCards, deferredSchools.length])

  const richSchools = hasDeferredCards
    ? deferredSchools.slice(0, richCount)
    : deferredSchools
  const tailSchools = hasDeferredCards ? deferredSchools.slice(richCount) : []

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
          {richSchools.map((school, index) => (
            <Grid
              key={school.id}
              ref={
                hasDeferredCards && index === richSchools.length - 1
                  ? sentinelRef
                  : undefined
              }
              size={{ xs: 12, sm: 6, lg: 4 }}
              role="listitem"
              sx={cardItemSx}
            >
              <MemoSchoolCard school={school} />
            </Grid>
          ))}
          {tailSchools.map((school) => (
            <Grid
              key={school.id}
              size={{ xs: 12, sm: 6, lg: 4 }}
              role="listitem"
              sx={cardItemSx}
            >
              <a
                href={school.seoUrl}
                aria-label={t("directory.card.linkLabel", {
                  school: school.name,
                })}
                style={deferredLinkStyle}
              >
                {school.name}
              </a>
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
