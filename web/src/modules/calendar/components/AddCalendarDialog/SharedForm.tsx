import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"
import { AppButton } from "@/design/components"
import { extractCalendarToken } from "../../business/calendarToken"
import type { FormHelpers } from "../../types"

const schema = z
  .object({
    link: z.string().transform((value, ctx) => {
      const token = extractCalendarToken(value)
      if (token) return token
      ctx.issues.push({
        code: "custom",
        message: "Ce lien de partage n'est pas reconnu.",
        input: value,
      })
      return z.NEVER
    }),
  })
  .transform(({ link }) => ({ token: link }))

export type SharedFormValues = z.output<typeof schema>
export type SharedFormFields = z.input<typeof schema>

export type SharedFormProps = {
  /** Prefills the field (a `/c/<token>` link was opened). */
  initialValue: string
  pending: boolean
  onSubmit: (
    values: SharedFormValues,
    helpers: FormHelpers<SharedFormFields>,
  ) => void
}

/** A share link (timecalendar.app/c/…) or its code. */
export function SharedForm({
  initialValue,
  pending,
  onSubmit,
}: SharedFormProps) {
  const { control, handleSubmit, setError, reset, formState } = useForm<
    SharedFormFields,
    unknown,
    SharedFormValues
  >({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { link: initialValue },
  })

  return (
    <Stack
      component="form"
      spacing={3}
      noValidate
      onSubmit={(event) =>
        void handleSubmit((values) => onSubmit(values, { setError, reset }))(
          event,
        )
      }
    >
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        Collez le lien qu’un camarade vous a partagé (timecalendar.app/c/…) ou
        directement son code.
      </Typography>
      <Controller
        control={control}
        name="link"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            autoFocus
            fullWidth
            required
            label="Lien partagé ou code"
            error={fieldState.invalid}
            helperText={fieldState.error?.message ?? " "}
            slotProps={{
              htmlInput: { spellCheck: false, autoCapitalize: "none" },
            }}
          />
        )}
      />
      {formState.errors.root && (
        <Alert severity="error">{formState.errors.root.message}</Alert>
      )}
      <AppButton type="submit" loading={pending}>
        Ajouter ce calendrier
      </AppButton>
    </Stack>
  )
}
