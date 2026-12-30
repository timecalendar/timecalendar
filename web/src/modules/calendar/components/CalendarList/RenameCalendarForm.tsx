import "@/lib/zod-setup"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import { zodResolver } from "@hookform/resolvers/zod"
import type { TFunction } from "i18next"
import { useMemo } from "react"
import { Controller, useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import type { FormHelpers } from "../../types"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"

const createSchema = (t: TFunction<"calendar">) =>
  z.object({
    name: z
      .string()
      .trim()
      .min(1, t("calendarList.renameSheet.nameRequired"))
      .max(CALENDAR_NAME_MAX_LENGTH, t("calendarList.renameSheet.nameMax")),
  })

type Schema = ReturnType<typeof createSchema>
export type RenameCalendarValues = z.output<Schema>
export type RenameCalendarFields = z.input<Schema>

export type RenameCalendarFormProps = {
  /** Lets the sheet's footer button submit this form. */
  formId: string
  defaultName: string
  pending?: boolean
  error?: string | null
  onSubmit: (
    values: RenameCalendarValues,
    helpers: FormHelpers<RenameCalendarFields>,
  ) => void
}

/** The new name of a calendar. */
export function RenameCalendarForm({
  formId,
  defaultName,
  pending = false,
  error = null,
  onSubmit,
}: RenameCalendarFormProps) {
  const { t } = useTranslation("calendar")
  const schema = useMemo(() => createSchema(t), [t])
  const { control, handleSubmit, setError, reset } = useForm<
    RenameCalendarFields,
    unknown,
    RenameCalendarValues
  >({ resolver: zodResolver(schema), defaultValues: { name: defaultName } })

  return (
    <Stack
      component="form"
      id={formId}
      spacing={2}
      noValidate
      onSubmit={(event) =>
        void handleSubmit((values) => {
          if (pending) return
          onSubmit(values, { setError, reset })
        })(event)
      }
      sx={{ pt: 2 }}
    >
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <CalendarTextFieldUI
            {...field}
            autoFocus
            fullWidth
            disabled={pending}
            label={t("calendarList.renameSheet.nameLabel")}
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{ htmlInput: { maxLength: CALENDAR_NAME_MAX_LENGTH } }}
          />
        )}
      />
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  )
}
