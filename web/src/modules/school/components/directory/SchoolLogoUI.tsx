import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import type { SchoolSummary } from "@/modules/school/types/school"

/** The school's logo on a white tile, or a school icon when it has none. */
export function SchoolLogoUI({
  school,
  size = 80,
}: {
  school: Pick<SchoolSummary, "name" | "imageUrl">
  size?: number
}) {
  const { t } = useTranslation("school")
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: size <= 60 ? "12px" : "16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        backgroundColor: "#FFFFFF",
        border: 1,
        borderColor: "border.default",
        p: size <= 60 ? 0.75 : 1,
      }}
    >
      {school.imageUrl ? (
        <img
          src={school.imageUrl}
          alt={t("directory.card.logoAlt", { school: school.name })}
          loading="lazy"
          width={size}
          height={size}
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      ) : (
        <SchoolRounded
          aria-hidden
          sx={{ fontSize: Math.round(size * 0.5), color: "#64625D" }}
        />
      )}
    </Box>
  )
}
