import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useController, type Control } from "react-hook-form"
import { useTranslation } from "react-i18next"
import {
  type EventFormValues,
  type EventTime,
  TIME_FIELDS,
  type TypedTexts,
} from "@timecalendar/client-core/events"
import { DetailRow, TitleField } from "@timecalendar/design/components"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { EventColorPickerUI } from "./EventColorPickerUI"
import { EventTimeFieldsUI } from "./EventTimeFieldsUI"
import type { ChangeTime } from "./useEventTimeFields"
import type { FormEvent } from "./useFormEvent"

export type PersonalEventFieldsProps = {
  control: Control<EventFormValues>
  /** The time of the event: what the student did not type shows it. */
  time: EventTime
  /** Hears where the student is, and what they type. */
  formEvent: Pick<FormEvent, "enter" | "enterTime" | "leave" | "type">
  /** The start moves the end with it, so the form sets both. */
  onChangeTime: ChangeTime
  onEndsSameDay: () => void
  /** What the hours mean for the other dates of a series. */
  timeNote?: string | null
  /** How the event repeats, under its time. */
  repeat?: ReactNode
}

/** One of the texts, or the colour. The form keeps it, and hears that it was typed. */
function useTextOfForm(
  name: keyof TypedTexts,
  control: Control<EventFormValues>,
  { enter, leave, type }: PersonalEventFieldsProps["formEvent"],
) {
  const { field, fieldState } = useController({ control, name })
  const { ref: inputRef, onChange, onBlur, ...kept } = field
  return {
    field: {
      ...kept,
      inputRef,
      onFocus: () => enter([name]),
      onBlur: () => {
        onBlur()
        leave([name])
      },
    },
    error: fieldState.error?.message,
    change: (text: string) => {
      onChange(text)
      type(name, text)
    },
  }
}

/** The fields of a personal event: its title, when, then the rest. */
export function PersonalEventFields({
  control,
  time,
  formEvent,
  onChangeTime,
  onEndsSameDay,
  timeNote = null,
  repeat,
}: PersonalEventFieldsProps) {
  const { t } = useTranslation("calendar")
  // In the order of the screen: a refused save goes to the first wrong field.
  const title = useTextOfForm("title", control, formEvent)
  const startsAt = useController({ control, name: "startsAt" })
  const endsAt = useController({ control, name: "endsAt" })
  const location = useTextOfForm("location", control, formEvent)
  const color = useTextOfForm("color", control, formEvent)
  const description = useTextOfForm("description", control, formEvent)

  return (
    <>
      <TitleField
        {...title.field}
        onChange={(event) => title.change(event.target.value)}
        label={t("personalEvents.form.title")}
        color={color.field.value}
        required
        autoFocus
        error={title.error}
      />
      <DetailRow icon={<AccessTimeRounded />} alignTo="field">
        <EventTimeFieldsUI
          now={time}
          onChange={onChangeTime}
          onEnter={formEvent.enterTime}
          onLeave={() => formEvent.leave(TIME_FIELDS)}
          start={{
            error: startsAt.fieldState.error?.message,
            inputRef: startsAt.field.ref,
          }}
          end={{
            error: endsAt.fieldState.error?.message,
            inputRef: endsAt.field.ref,
          }}
          onEndsSameDay={onEndsSameDay}
        />
        {/* Always there: a screen reader says what comes in it. */}
        <Box role="status">
          {timeNote && (
            <Typography
              variant="body2"
              sx={{ mt: 2.5, color: "text.secondary" }}
            >
              {timeNote}
            </Typography>
          )}
        </Box>
      </DetailRow>
      {repeat}
      <DetailRow icon={<PlaceOutlined />} alignTo="field">
        <CalendarTextFieldUI
          {...location.field}
          onChange={(event) => location.change(event.target.value)}
          fullWidth
          size="small"
          label={t("personalEvents.form.location")}
        />
      </DetailRow>
      <DetailRow icon={<PaletteOutlined />} alignTo="field">
        <Box onFocus={color.field.onFocus} onBlur={color.field.onBlur}>
          <EventColorPickerUI
            value={color.field.value}
            onChange={color.change}
          />
        </Box>
      </DetailRow>
      <DetailRow icon={<NotesRounded />} alignTo="field">
        <CalendarTextFieldUI
          {...description.field}
          onChange={(event) => description.change(event.target.value)}
          fullWidth
          multiline
          minRows={2}
          maxRows={6}
          size="small"
          label={t("personalEvents.form.description")}
        />
      </DetailRow>
    </>
  )
}
