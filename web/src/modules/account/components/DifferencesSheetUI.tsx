import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type {
  DateDifference,
  FieldDifference,
} from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import {
  type RepeatWords,
  useRepeatWords,
} from "@/modules/calendar/business/useRepeatWords"
import { type DateLabel, dateText } from "../business/markedDates"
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
type Line = FieldDifference & { label: Label }

export type DifferencesSheetUIProps = {
  open: boolean
  differences: readonly FieldDifference[]
  onClose: () => void
}

const keyOf = ({ kind, record }: FieldDifference) => `${kind} ${record}`

const labelOf = (field: string): Label =>
  field === "partOf"
    ? "repeat"
    : (FIELDS.find((each) => each === field) ?? "other")

/** One line for each label of an item: all that has no words is one. */
function toLines(
  differences: readonly FieldDifference[],
  repeatWords: RepeatWords,
): ReadonlyMap<string, Line> {
  // Two rules can read the same. Then their line says that dates can differ.
  const toRead = new Set(
    differences
      .filter(
        ({ field, onDevice, inAccount }) =>
          field === "repeat" &&
          repeatWords(onDevice) !== repeatWords(inAccount),
      )
      .map(keyOf),
  )
  return new Map(
    differences
      // Nobody can read a series by its id. The line of the rule already says it.
      .filter((one) => one.field !== "partOf" || !toRead.has(keyOf(one)))
      .map((one) => {
        const label = labelOf(one.field)
        const field =
          label === "repeat" && !toRead.has(keyOf(one)) ? "partOf" : one.field
        return [`${keyOf(one)} ${label}`, { ...one, field, label }]
      }),
  )
}

const DATE_LABELS = {
  removed: "removedDate",
  changed: "changedDate",
} satisfies Record<NonNullable<DateDifference["question"]>, DateLabel>

const dateLabelOf = ({ question }: DateDifference) =>
  question ? DATE_LABELS[question] : "date"

/** Yes or no to the label, or what this side did of the date. */
const dateValueOf = (
  date: DateDifference,
  side: "onDevice" | "inAccount",
): "yes" | "no" | "removed" | "changed" => {
  const state = date[side]
  if (state === "shown") return "no"
  return date.question ? "yes" : state
}

/** Both values of each field that differed. The one of the account was kept. */
export function DifferencesSheetUI({
  open,
  differences,
  onClose,
}: DifferencesSheetUIProps) {
  const { t, i18n } = useTranslation("account")
  const lines = toLines(differences, useRepeatWords())
  const labelText = ({ label, date }: Line) => {
    if (!date) return t(`compare.fields.${label}`)
    const day = date.startsAt === null ? null : new Date(date.startsAt)
    return dateText({ label: dateLabelOf(date), day }, t, i18n.language)
  }
  return (
    <ResponsiveSheet open={open} onClose={onClose} title={t("compare.title")}>
      <Stack component="ul" spacing={4} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {[...lines].map(([key, line]) => {
          const { name, field, label, date } = line
          const sentence =
            field === "partOf" || (date && date.onDevice === date.inAccount)
              ? t("compare.otherDates")
              : label === "other" && t("compare.other")
          return (
            <li key={key}>
              <Typography
                component="h3"
                variant="label"
                sx={{ overflowWrap: "anywhere" }}
              >
                {`${name ?? t("compare.dateOfEvent")} · ${labelText(line)}`}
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
                        {date ? (
                          t(`compare.${dateValueOf(date, side)}`)
                        ) : (
                          <DifferenceValueUI field={field} value={line[side]} />
                        )}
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
