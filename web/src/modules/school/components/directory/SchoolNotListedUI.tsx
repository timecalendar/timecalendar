import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ButtonLink } from "@/components/RouterLink"
import { AppCTAs } from "@/modules/home/components/AppCTAs"

/** Reassures students whose school is missing: any iCal export works. */
export function SchoolNotListedUI() {
  const { t, i18n } = useTranslation("school")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false

  return (
    <Box component="aside" sx={{ mt: { xs: 10, md: 14 } }}>
      <Box
        sx={(theme) => ({
          borderRadius: { xs: "24px", md: "32px" },
          backgroundColor: "#141416",
          color: "#FFFFFF",
          border: "1px solid #2A2A2F",
          px: { xs: 5, sm: 8, md: 10 },
          py: { xs: 7, md: 9 },
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.15fr 0.85fr" },
          gap: { xs: 6, md: 8 },
          alignItems: "center",
          ...theme.applyStyles("dark", {
            backgroundColor: "#18181B",
            borderColor: "#2D2D32",
          }),
        })}
      >
        <Stack spacing={2.5}>
          <Typography
            variant="h2"
            component="h3"
            sx={{
              color: "#FFFFFF",
              fontSize: { xs: "1.65rem", md: "2.1rem" },
              letterSpacing: "-0.025em",
            }}
          >
            {t("directory.notListed.title")}
          </Typography>
          <Typography
            sx={{ color: "#C8C7C2", fontSize: "1rem", lineHeight: 1.65 }}
          >
            {t("directory.notListed.description")}
          </Typography>
        </Stack>

        <Stack
          spacing={3}
          sx={{ alignItems: { xs: "flex-start", md: "flex-end" } }}
        >
          <Stack
            direction="row"
            spacing={2}
            useFlexGap
            sx={{ flexWrap: "wrap" }}
          >
            <AppCTAs lang={isEn ? "en" : "fr"} onDark />
          </Stack>
          <ButtonLink
            to="/guides"
            size="large"
            forward
            sx={{
              backgroundColor: "#FFFFFF",
              color: "#141416",
              "&:hover": { backgroundColor: "#E8E8E4" },
            }}
          >
            {t("directory.notListed.cta")}
          </ButtonLink>
        </Stack>
      </Box>
    </Box>
  )
}
