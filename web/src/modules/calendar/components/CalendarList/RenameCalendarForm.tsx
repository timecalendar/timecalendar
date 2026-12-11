import Box from "@mui/material/Box"
import TextField from "@mui/material/TextField"
import { zodResolver } from "@hookform/resolvers/zod"
import type { TFunction } from "i18next"
import { useMemo } from "react"
import { Controller, useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import type { FormHelpers } from "../../types"

const createSchema = (t: TFunction<"calendar">) =>
  z.object({
    name: z
      .string()
      .trim()
      .min(1, t("calendarList.renameSheet.nameRequired"))
      .max(120, t("calendarList.renameSheet.nameMax")),
  })

type Schema = ReturnType<typeof createSchema>
export type RenameCalendarValues = z.output<Schema>
export type RenameCalendarFields = z.input<Schema>

export type RenameCalendarFormProps = {
  /** Lets the sheet's footer button submit this form. */
  formId: string
  defaultName: string
  onSubmit: (
    values: RenameCalendarValues,
    helpers: FormHelpers<RenameCalendarFields>,
  ) => void
}

/** The new name of a calendar. */
export function RenameCalendarForm({
  formId,
  defaultName,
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
    <Box
      component="form"
      id={formId}
      noValidate
      onSubmit={(event) =>
        void handleSubmit((values) => onSubmit(values, { setError, reset }))(
          event,
        )
      }
      sx={{ pt: 2 }}
    >
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            autoFocus
            fullWidth
            label={t("calendarList.renameSheet.nameLabel")}
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
        )}
      />
    </Box>
  )
}
