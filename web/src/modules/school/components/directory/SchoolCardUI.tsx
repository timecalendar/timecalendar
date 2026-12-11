import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@timecalendar/design/components"
import type { SchoolSummary } from "@/modules/school/types/school"
import { SchoolCardLinkUI } from "./SchoolCardLinkUI"
import { SchoolLogoUI } from "./SchoolLogoUI"

/** A school of the directory, linking to its landing page. */
export function SchoolCardUI({ school }: { school: SchoolSummary }) {
  const { t } = useTranslation("school")
  return (
    <SchoolCardLinkUI
      seoUrl={school.seoUrl}
      label={t("directory.card.linkLabel", { school: school.name })}
    >
      <SurfaceCard interactive padding="lg" component="article">
        <Stack
          spacing={5}
          sx={{ alignItems: "center", textAlign: "center", height: "100%" }}
        >
          <SchoolLogoUI school={school} />
          <Typography variant="title" component="h3" sx={{ flexGrow: 1 }}>
            {school.name}
          </Typography>
          <Button
            component="span"
            variant="soft"
            fullWidth
            endIcon={<ChevronRightRounded />}
            tabIndex={-1}
          >
            {t("directory.card.cta")}
          </Button>
        </Stack>
      </SurfaceCard>
    </SchoolCardLinkUI>
  )
}
