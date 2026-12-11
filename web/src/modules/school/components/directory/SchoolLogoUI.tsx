import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import type { SchoolSummary } from "@/modules/school/types/school"

/** The school's logo on a white tile, or a school icon when it has none. */
export function SchoolLogoUI({
  school,
}: {
  school: Pick<SchoolSummary, "name" | "imageUrl">
}) {
  const { t } = useTranslation("school")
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
          alt={t("directory.card.logoAlt", { school: school.name })}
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
