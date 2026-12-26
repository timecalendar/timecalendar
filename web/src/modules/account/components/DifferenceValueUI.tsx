import Box from "@mui/material/Box"
import type { Json } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { useRepeatWords } from "@/modules/calendar/business/useRepeatWords"
import { dayOf, timeOf } from "../business/moments"
import { useColorName } from "../business/useColorName"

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
  const colorName = useColorName()
  const repeatWords = useRepeatWords()
  if (value === null || value === "") return t("compare.none")
  if (typeof value === "boolean") return t(value ? "compare.yes" : "compare.no")
  if (field === "repeat") return repeatWords(value)
  if (isTime(value))
    return `${dayOf(value.startsAt, i18n.language)}, ${timeOf(value.startsAt)} - ${timeOf(value.endsAt)}`
  if (typeof value === "object") return t("compare.other")
  // Only an exam is a choice: elsewhere, "yes" is what the student wrote.
  if (field === "exam" && (value === "yes" || value === "no"))
    return t(`compare.${value}`)
  if (field !== "color") return value
  return (
    <Box
      component="span"
      role="img"
      aria-label={colorName(String(value))}
      sx={{
        display: "inline-block",
        width: 14,
        height: 14,
        borderRadius: "50%",
        verticalAlign: "-2px",
        bgcolor: String(value),
      }}
    />
  )
}
