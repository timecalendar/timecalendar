import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardRounded"
import GroupsRounded from "@mui/icons-material/GroupsRounded"
import PlaceRounded from "@mui/icons-material/PlaceRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"
import { BrandBand } from "@/modules/shared/components/ui/BrandBand"
import { glassTile } from "./glassTile"
import { HeroStatUI } from "./HeroStatUI"

export function SchoolsHeroUI() {
  const { t } = useTranslation("school")
  return (
    <BrandBand py={{ xs: 14, md: 18 }}>
      <Stack spacing={8} sx={{ alignItems: "center", textAlign: "center" }}>
        <Box
          aria-hidden
          sx={{
            ...glassTile,
            width: 72,
            height: 72,
            borderRadius: "20px",
            "& svg": { fontSize: 36 },
          }}
        >
          <SchoolRounded />
        </Box>
        <Stack spacing={5} sx={{ alignItems: "center" }}>
          <Typography
            variant="display"
            component="h1"
            sx={{ fontSize: { xs: "2.5rem", md: "3.75rem" } }}
          >
            <Trans t={t} i18nKey="directory.hero.title" />
          </Typography>
          <Typography
            sx={{
              fontSize: { xs: "1.125rem", md: "1.375rem" },
              maxWidth: 720,
              opacity: 0.92,
            }}
          >
            {t("directory.hero.subtitle")}
          </Typography>
        </Stack>
        <Stack
          direction="row"
          spacing={12}
          sx={{ display: { xs: "none", md: "flex" }, pt: 2 }}
        >
          <HeroStatUI
            icon={<GroupsRounded />}
            value="50k+"
            label={t("directory.hero.stats.students")}
          />
          <HeroStatUI
            icon={<PlaceRounded />}
            value="100+"
            label={t("directory.hero.stats.schools")}
          />
          <HeroStatUI
            icon={<SchoolRounded />}
            value="500+"
            label={t("directory.hero.stats.programs")}
          />
        </Stack>
        <Box
          aria-hidden
          sx={{
            ...glassTile,
            width: 40,
            height: 40,
            borderRadius: "50%",
            border: 0,
            "@media (prefers-reduced-motion: no-preference)": {
              animation: "tc-bounce 1.6s infinite",
            },
            "@keyframes tc-bounce": {
              "0%, 100%": { transform: "translateY(-20%)" },
              "50%": { transform: "translateY(0)" },
            },
          }}
        >
          <ArrowDownwardRounded fontSize="small" />
        </Box>
      </Stack>
    </BrandBand>
  )
}
