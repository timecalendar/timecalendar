import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useController, type Control } from "react-hook-form"
import { useTranslation } from "react-i18next"
import type { EventFormValues } from "@timecalendar/client-core/events"
import { DetailRow, TitleField } from "@timecalendar/design/components"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { EventColorPickerUI } from "./EventColorPickerUI"
import { EventTimeFieldsUI } from "./EventTimeFieldsUI"
import type { ChangeTime } from "./useEventTimeFields"

export type PersonalEventFieldsProps = {
  control: Control<EventFormValues>
  /** The day of the event, until the student types another one. */
  day: Date
  /** The start moves the end with it, so the form sets both. */
  onChangeTime: ChangeTime
  onEndsSameDay: () => void
  /** What the hours mean for the other dates of a series. */
  timeNote?: string | null
  /** How the event repeats, under its time. */
  repeat?: ReactNode
}

/** The fields of a personal event: its title, when, then the rest. */
export function PersonalEventFields({
  control,
  day,
  onChangeTime,
  onEndsSameDay,
  timeNote = null,
  repeat,
}: PersonalEventFieldsProps) {
  const { t } = useTranslation("calendar")
  const title = useController({ control, name: "title" })
  const startsAt = useController({ control, name: "startsAt" })
  const endsAt = useController({ control, name: "endsAt" })
  const location = useController({ control, name: "location" })
  const color = useController({ control, name: "color" })
  const description = useController({ control, name: "description" })
  const { ref: titleRef, ...titleField } = title.field
  const { ref: locationRef, ...locationField } = location.field
  const { ref: descriptionRef, ...descriptionField } = description.field

  return (
    <>
      <TitleField
        {...titleField}
        inputRef={titleRef}
        label={t("personalEvents.form.title")}
        color={color.field.value}
        required
        autoFocus
        error={title.fieldState.error?.message}
      />
      <DetailRow icon={<AccessTimeRounded />} alignTo="field">
        <EventTimeFieldsUI
          initialTime={{
            startsAt: startsAt.field.value,
            endsAt: endsAt.field.value,
          }}
          day={day}
          onChange={onChangeTime}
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
          {...locationField}
          inputRef={locationRef}
          fullWidth
          size="small"
          label={t("personalEvents.form.location")}
        />
      </DetailRow>
      <DetailRow icon={<PaletteOutlined />} alignTo="field">
        <EventColorPickerUI
          value={color.field.value}
          onChange={color.field.onChange}
        />
      </DetailRow>
      <DetailRow icon={<NotesRounded />} alignTo="field">
        <CalendarTextFieldUI
          {...descriptionField}
          inputRef={descriptionRef}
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
