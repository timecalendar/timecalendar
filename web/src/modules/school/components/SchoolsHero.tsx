import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardRounded"
import GroupsRounded from "@mui/icons-material/GroupsRounded"
import PlaceRounded from "@mui/icons-material/PlaceRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { BrandBand } from "@/modules/shared/components/ui/BrandBand"

const glassTile = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "rgba(255, 255, 255, 0.16)",
  border: "1px solid rgba(255, 255, 255, 0.28)",
} as const

function Stat({
  icon,
  value,
  label,
}: {
  icon: ReactNode
  value: string
  label: string
}) {
  return (
    <Stack direction="row" spacing={3} sx={{ alignItems: "center" }}>
      <Box
        aria-hidden
        sx={{ ...glassTile, width: 48, height: 48, borderRadius: "12px" }}
      >
        {icon}
      </Box>
      <Box sx={{ textAlign: "start" }}>
        <Typography
          sx={{ fontSize: "1.5rem", fontWeight: 800, lineHeight: 1.1 }}
        >
          {value}
        </Typography>
        <Typography variant="body2" sx={{ opacity: 0.9 }}>
          {label}
        </Typography>
      </Box>
    </Stack>
  )
}

export function SchoolsHero() {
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
            Choisissez votre
            <br />
            établissement
          </Typography>
          <Typography
            sx={{
              fontSize: { xs: "1.125rem", md: "1.375rem" },
              maxWidth: 720,
              opacity: 0.92,
            }}
          >
            Sélectionnez votre université et accédez à votre emploi du temps
            personnalisé
          </Typography>
        </Stack>
        <Stack
          direction="row"
          spacing={12}
          sx={{ display: { xs: "none", md: "flex" }, pt: 2 }}
        >
          <Stat icon={<GroupsRounded />} value="50k+" label="Étudiants" />
          <Stat icon={<PlaceRounded />} value="100+" label="Établissements" />
          <Stat icon={<SchoolRounded />} value="500+" label="Formations" />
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
