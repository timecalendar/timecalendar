import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { FieldDifference } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { markLabel } from "../business/markedDates"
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
type Label = (typeof FIELDS)[number] | ReturnType<typeof markLabel> | "other"

export type DifferencesSheetUIProps = {
  open: boolean
  differences: readonly FieldDifference[]
  /** The records of the marks whose date is an event of its own. */
  replacedDates: ReadonlySet<string>
  onClose: () => void
}

const keyOf = ({ kind, record }: FieldDifference) => `${kind} ${record}`

/** One line for each label of an item: all that has no words is one. */
function toLines(
  differences: readonly FieldDifference[],
  replacedDates: ReadonlySet<string>,
): ReadonlyMap<string, FieldDifference & { label: Label }> {
  const repeating = new Set(
    differences.filter(({ field }) => field === "repeat").map(keyOf),
  )
  const labelOf = ({ kind, record, field }: FieldDifference): Label => {
    if (kind === "dateMark" && field === "hidden")
      return markLabel({ isReplaced: replacedDates.has(record) })
    if (field === "partOf") return "repeat"
    return FIELDS.find((each) => each === field) ?? "other"
  }
  return new Map(
    differences
      // Nobody can read a series by its id. The line of the rule already says it.
      .filter((one) => one.field !== "partOf" || !repeating.has(keyOf(one)))
      .map((one) => {
        const label = labelOf(one)
        return [`${keyOf(one)} ${label}`, { ...one, label }]
      }),
  )
}

/** Both values of each field that differed. The one of the account was kept. */
export function DifferencesSheetUI({
  open,
  differences,
  replacedDates,
  onClose,
}: DifferencesSheetUIProps) {
  const { t } = useTranslation("account")
  const lines = toLines(differences, replacedDates)
  return (
    <ResponsiveSheet open={open} onClose={onClose} title={t("compare.title")}>
      <Stack component="ul" spacing={4} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {[...lines].map(([key, { name, field, label, ...values }]) => {
          const sentence =
            field === "partOf"
              ? t("compare.otherDates")
              : label === "other" && t("compare.other")
          return (
            <li key={key}>
              <Typography
                component="h3"
                variant="label"
                sx={{ overflowWrap: "anywhere" }}
              >
                {`${name ?? t("compare.dateOfEvent")} · ${t(`compare.fields.${label}`)}`}
              </Typography>
              {sentence ? (
                <Typography>{sentence}</Typography>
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
