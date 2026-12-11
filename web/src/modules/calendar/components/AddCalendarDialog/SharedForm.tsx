import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { zodResolver } from "@hookform/resolvers/zod"
import type { TFunction } from "i18next"
import { useMemo } from "react"
import { Controller, useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { AppButton } from "@timecalendar/design/components"
import { extractCalendarToken } from "../../business/calendarToken"
import type { FormHelpers } from "../../types"

const createSchema = (t: TFunction<"calendar">) =>
  z
    .object({
      link: z.string().transform((value, ctx) => {
        const token = extractCalendarToken(value)
        if (token) return token
        ctx.issues.push({
          code: "custom",
          message: t("addCalendar.shared.unrecognized"),
          input: value,
        })
        return z.NEVER
      }),
    })
    .transform(({ link }) => ({ token: link }))

type Schema = ReturnType<typeof createSchema>
export type SharedFormValues = z.output<Schema>
export type SharedFormFields = z.input<Schema>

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
  const { t } = useTranslation("calendar")
  const schema = useMemo(() => createSchema(t), [t])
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
        {t("addCalendar.shared.intro")}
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
            label={t("addCalendar.shared.label")}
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
        {t("addCalendar.shared.submit")}
      </AppButton>
    </Stack>
  )
}
