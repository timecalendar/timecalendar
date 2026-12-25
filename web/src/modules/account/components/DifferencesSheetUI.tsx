import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { FieldDifference } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { DifferenceValueUI } from "./DifferenceValueUI"

const FIELDS = [
  "name",
  "title",
  "color",
  "emoji",
  "note",
  "exam",
  "hidden",
  "visible",
  "time",
  "repeat",
  "location",
  "description",
  "text",
  "done",
] as const

/** This version has no words for the others, such as the name of a date. */
const labelOf = (field: string) =>
  FIELDS.find((each) => each === field) ?? "other"

export type DifferencesSheetUIProps = {
  open: boolean
  differences: readonly FieldDifference[]
  onClose: () => void
}

/** Both values of each field that differed. The one of the account was kept. */
export function DifferencesSheetUI({
  open,
  differences,
  onClose,
}: DifferencesSheetUIProps) {
  const { t } = useTranslation("account")
  // All that has no words is one line of its item.
  const lines = new Map(
    differences.map((one) => [
      `${one.kind} ${one.record} ${labelOf(one.field)}`,
      one,
    ]),
  )
  return (
    <ResponsiveSheet open={open} onClose={onClose} title={t("compare.title")}>
      <Stack component="ul" spacing={4} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {[...lines].map(([key, { name, field, ...values }]) => {
          const label = labelOf(field)
          return (
            <li key={key}>
              <Typography
                component="h3"
                variant="label"
                sx={{ overflowWrap: "anywhere" }}
              >
                {`${name ?? t("compare.dateOfEvent")} · ${t(`compare.fields.${label}`)}`}
              </Typography>
              {label === "other" ? (
                <Typography>{t("compare.other")}</Typography>
              ) : (
                <Box
                  component="dl"
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    columnGap: 4,
                    my: 1,
                  }}
                >
                  {(["onDevice", "inAccount"] as const).map((side) => (
                    <Box key={side} sx={{ minWidth: 0 }}>
                      <Typography
                        component="dt"
                        variant="caption"
                        sx={{ color: "text.secondary" }}
                      >
                        {t(`compare.${side}`)}
                      </Typography>
                      <Typography
                        component="dd"
                        sx={{
                          m: 0,
                          overflowWrap: "anywhere",
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        <DifferenceValueUI field={field} value={values[side]} />
                      </Typography>
                    </Box>
                  ))}
                </Box>
              )}
            </li>
          )
        })}
      </Stack>
    </ResponsiveSheet>
  )
}
