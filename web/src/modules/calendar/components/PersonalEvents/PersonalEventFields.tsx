import TextField from "@mui/material/TextField"
import { Controller, type Control } from "react-hook-form"
import { useTranslation } from "react-i18next"
import type { EventFormValues } from "@timecalendar/client-core/events"
import { DateTimeFieldUI } from "./DateTimeFieldUI"
import { EventColorPickerUI } from "./EventColorPickerUI"

export type PersonalEventFieldsProps = {
  control: Control<EventFormValues>
  initialColor: string
  focusTitle: boolean
  /** The start moves the end with it, so the form sets both. */
  onChangeTime: (field: "startsAt" | "endsAt", value: Date) => void
}

/** The fields of a personal event. */
export function PersonalEventFields({
  control,
  initialColor,
  focusTitle,
  onChangeTime,
}: PersonalEventFieldsProps) {
  const { t } = useTranslation("calendar")
  return (
    <>
      <Controller
        control={control}
        name="title"
        render={({ field: { ref, ...field }, fieldState }) => (
          <TextField
            {...field}
            inputRef={ref}
            autoFocus={focusTitle}
            fullWidth
            size="small"
            label={t("personalEvents.form.title")}
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{
              htmlInput: { required: true, autoComplete: "off" },
            }}
          />
        )}
      />
      <Controller
        control={control}
        name="startsAt"
        render={({ field, fieldState }) => (
          <DateTimeFieldUI
            dateLabel={t("personalEvents.form.startDate")}
            timeLabel={t("personalEvents.form.startTime")}
            value={field.value}
            onChange={(value) => onChangeTime("startsAt", value)}
            inputRef={field.ref}
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="endsAt"
        render={({ field, fieldState }) => (
          <DateTimeFieldUI
            dateLabel={t("personalEvents.form.endDate")}
            timeLabel={t("personalEvents.form.endTime")}
            value={field.value}
            onChange={(value) => onChangeTime("endsAt", value)}
            inputRef={field.ref}
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="location"
        render={({ field: { ref, ...field } }) => (
          <TextField
            {...field}
            inputRef={ref}
            fullWidth
            size="small"
            label={t("personalEvents.form.location")}
          />
        )}
      />
      <Controller
        control={control}
        name="color"
        render={({ field }) => (
          <EventColorPickerUI
            value={field.value}
            initialColor={initialColor}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="description"
        render={({ field: { ref, ...field } }) => (
          <TextField
            {...field}
            inputRef={ref}
            fullWidth
            multiline
            minRows={2}
            maxRows={6}
            size="small"
            label={t("personalEvents.form.description")}
          />
        )}
      />
    </>
  )
}
