import Box from "@mui/material/Box"
import TextField from "@mui/material/TextField"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"
import type { FormHelpers } from "../../types"

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Donnez un nom à ce calendrier.")
    .max(120, "120 caractères au maximum."),
})

export type RenameCalendarValues = z.output<typeof schema>
export type RenameCalendarFields = z.input<typeof schema>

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
            label="Nom"
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
        )}
      />
    </Box>
  )
}
