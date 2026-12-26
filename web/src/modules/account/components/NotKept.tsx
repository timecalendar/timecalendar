import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { FieldDifference } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { countItems, haveNamedFields } from "../business/differences"
import { useReplacedDates } from "../business/markedDates"
import { DifferencesSheetUI } from "./DifferencesSheetUI"

export type NotKeptProps = { differences: readonly FieldDifference[] }

/** The values typed here that no copy will hold, before the student answers. */
export function NotKept({ differences }: NotKeptProps) {
  const { t } = useTranslation("account")
  const [comparing, setComparing] = useState(false)
  const replacedDates = useReplacedDates()
  const count = countItems(differences)
  const what = haveNamedFields(differences)
    ? "joining.notKeptSubjects"
    : "joining.notKeptItems"
  return (
    <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
      <Typography>{t(what, { count })}</Typography>
      <AppButton variant="text" onClick={() => setComparing(true)}>
        {t("joining.compare")}
      </AppButton>
      <DifferencesSheetUI
        open={comparing}
        differences={differences}
        replacedDates={replacedDates}
        onClose={() => setComparing(false)}
      />
    </Stack>
  )
}
