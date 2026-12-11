import StarRounded from "@mui/icons-material/StarRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"

/** A five-star rating, read out once as a whole. */
export function StarsUI({ size }: { size: number }) {
  const { t } = useTranslation("school")
  return (
    <Stack direction="row" spacing={0.5} aria-label={t("cta.stars")} role="img">
      {Array.from({ length: 5 }, (_, i) => (
        <StarRounded
          key={i}
          aria-hidden
          sx={{ fontSize: size, color: "#FFE082" }}
        />
      ))}
    </Stack>
  )
}
