import Box from "@mui/material/Box"
import type { Json } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { dayOf, timeOf } from "../business/moments"

const isTime = (value: Json): value is { startsAt: string; endsAt: string } =>
  typeof value === "object" && value !== null && "startsAt" in value

/** One value of a field, as a student reads it. */
export function DifferenceValueUI({
  field,
  value,
}: {
  field: string
  value: Json
}) {
  const { t, i18n } = useTranslation("account")
  if (value === null || value === "") return t("compare.none")
  if (value === true || value === "yes") return t("compare.yes")
  if (value === false || value === "no") return t("compare.no")
  if (isTime(value))
    return `${dayOf(value.startsAt, i18n.language)}, ${timeOf(value.startsAt)} - ${timeOf(value.endsAt)}`
  if (typeof value === "object") return null
  if (field !== "color") return value
  return (
    <>
      <Box
        component="span"
        sx={{
          display: "inline-block",
          width: 14,
          height: 14,
          borderRadius: "50%",
          verticalAlign: "-2px",
          mr: 1.5,
          bgcolor: String(value),
        }}
      />
      {value}
    </>
  )
}
