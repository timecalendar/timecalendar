import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { FieldDifference } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { type MarkedDates, markLabel } from "../business/markedDates"
import { dayOfYearOf } from "../business/moments"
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
type Label = (typeof FIELDS)[number] | "other"
type Line = FieldDifference & {
  label: Label | ReturnType<typeof markLabel>
  /** The day of a mark. Null when nothing here gives it. */
  day?: Date | null | undefined
}

export type DifferencesSheetUIProps = {
  open: boolean
  differences: readonly FieldDifference[]
  markedDates: MarkedDates
  onClose: () => void
}

const keyOf = ({ kind, record }: FieldDifference) => `${kind} ${record}`

/** One line for each label of an item: all that has no words is one. */
function toLines(
  differences: readonly FieldDifference[],
  markedDates: MarkedDates,
): ReadonlyMap<string, Line> {
  const repeating = new Set(
    differences.filter(({ field }) => field === "repeat").map(keyOf),
  )
  const readLabel = ({
    kind,
    record,
    field,
  }: FieldDifference): Pick<Line, "label" | "day"> => {
    if (kind === "dateMark" && field === "hidden") {
      const marked = markedDates.get(record)
      const label = markLabel({ isReplaced: marked?.isReplaced ?? false })
      return { label, day: marked?.date?.startsAt ?? null }
    }
    if (field === "partOf") return { label: "repeat" }
    return { label: FIELDS.find((each) => each === field) ?? "other" }
  }
  return new Map(
    differences
      // Nobody can read a series by its id. The line of the rule already says it.
      .filter((one) => one.field !== "partOf" || !repeating.has(keyOf(one)))
      .map((one) => {
        const read = readLabel(one)
        return [`${keyOf(one)} ${read.label}`, { ...one, ...read }]
      }),
  )
}

/** Both values of each field that differed. The one of the account was kept. */
export function DifferencesSheetUI({
  open,
  differences,
  markedDates,
  onClose,
}: DifferencesSheetUIProps) {
  const { t, i18n } = useTranslation("account")
  const lines = toLines(differences, markedDates)
  const labelText = ({ label, day }: Pick<Line, "label" | "day">) => {
    if (!day || (label !== "removedDate" && label !== "changedDate"))
      return t(`compare.fields.${label}`)
    return t(`compare.${label}On`, { day: dayOfYearOf(day, i18n.language) })
  }
  return (
    <ResponsiveSheet open={open} onClose={onClose} title={t("compare.title")}>
      <Stack component="ul" spacing={4} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {[...lines].map(([key, { name, field, label, day, ...values }]) => {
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
                {`${name ?? t("compare.dateOfEvent")} · ${labelText({ label, day })}`}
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
