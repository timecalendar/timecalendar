import RepeatRounded from "@mui/icons-material/RepeatRounded"
import Box from "@mui/material/Box"
import FormHelperText from "@mui/material/FormHelperText"
import Stack from "@mui/material/Stack"
import type {
  Day,
  RepeatForm,
  RepeatValues,
} from "@timecalendar/client-core/events"
import { DetailRow } from "@timecalendar/design/components"
import { type Ref, useId } from "react"
import { useTranslation } from "react-i18next"
import { wholeDate } from "../../../business/repeatFormWords"
import { RepeatChoiceField, type RepeatPage } from "./RepeatChoiceField"
import { RepeatEndFields } from "./RepeatEndFields"

export type RepeatFieldsProps = {
  /** What the student picked since the form opened. */
  values: RepeatValues
  onChange: (values: RepeatValues) => void
  /** What it gives. */
  form: RepeatForm
  onOpenPage: (page: RepeatPage) => void
  isMenuOpen: boolean
  onOpenMenu: (isOpen: boolean) => void
  /** The day of the last class of the timetable. */
  lastClass: Day | null
  /** The form was saved, and refused. */
  showsErrors: boolean
  selectRef: Ref<{ focus: () => void }>
  /** The field of the end. */
  endRef: Ref<HTMLElement>
}

/** How an event repeats, and until when once it does. */
export function RepeatFields({
  values,
  onChange,
  form,
  onOpenPage,
  isMenuOpen,
  onOpenMenu,
  lastClass,
  showsErrors,
  selectRef,
  endRef,
}: RepeatFieldsProps) {
  const { t, i18n } = useTranslation("repeat")
  const id = useId()
  const { first, skips, stops, error } = form
  const hasNoDates = error === "noDates"
  const notes = [
    first && t("first", { date: wholeDate(first, i18n.language) }),
    skips &&
      (skips.unit === "month"
        ? t("skipsMonths", { date: skips.date })
        : t("skipsYears")),
    stops && t(stops.hasDatesThatStay ? "stopsExcept" : "stops"),
  ].filter((note) => note !== null)

  return (
    <DetailRow
      icon={<RepeatRounded />}
      alignTo="field"
      hasGuide={form.choice !== null}
    >
      <RepeatChoiceField
        form={form}
        onChange={(choice) => onChange({ ...values, choice })}
        onOpenPage={onOpenPage}
        isMenuOpen={isMenuOpen}
        onOpenMenu={onOpenMenu}
        selectRef={selectRef}
        describedBy={id}
        hasError={hasNoDates}
      />
      {/* Always there: a screen reader says what comes in it. */}
      <Box role="status" id={id}>
        {hasNoDates ? (
          <FormHelperText error sx={{ mx: "14px" }}>
            {t("noDates")}
          </FormHelperText>
        ) : (
          notes.map((note) => (
            <FormHelperText key={note} sx={{ mx: "14px" }}>
              {note}
            </FormHelperText>
          ))
        )}
      </Box>
      {form.choice !== null && (
        <Stack sx={{ mt: 4 }}>
          <RepeatEndFields
            form={form}
            onChange={(end) => onChange({ ...values, end })}
            isPicked={values.end !== undefined}
            lastClass={lastClass}
            showsErrors={showsErrors}
            fieldsRef={endRef}
          />
        </Stack>
      )}
    </DetailRow>
  )
}
