import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"
import { AppButton } from "@/design/components"
import { normalizeIcalUrl } from "../../business/icalUrl"
import { CALENDAR_COLORS } from "../../store/workspaceReducers"
import type { FormHelpers } from "../../types"
import { ColorSwatchesUI } from "./ColorSwatchesUI"

const INVALID_URL =
  "Entrez un lien commençant par https://, http:// ou webcal://"

const schema = z.object({
  url: z.string().transform((value, ctx) => {
    const url = normalizeIcalUrl(value)
    if (url) return url
    ctx.issues.push({ code: "custom", message: INVALID_URL, input: value })
    return z.NEVER
  }),
  name: z.string().trim().max(120, "120 caractères au maximum."),
  color: z.enum(CALENDAR_COLORS),
})

export type IcalFormValues = z.output<typeof schema>
export type IcalFormFields = z.input<typeof schema>

export type IcalFormProps = {
  pending: boolean
  autoFocus?: boolean
  onSubmit: (
    values: IcalFormValues,
    helpers: FormHelpers<IcalFormFields>,
  ) => void
}

/** An iCal (.ics) link, a name and a colour for the new calendar. */
export function IcalForm({
  pending,
  autoFocus = true,
  onSubmit,
}: IcalFormProps) {
  const { control, handleSubmit, setError, reset, formState } = useForm<
    IcalFormFields,
    unknown,
    IcalFormValues
  >({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { url: "", name: "", color: CALENDAR_COLORS[0] },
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
      <Controller
        control={control}
        name="url"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            autoFocus={autoFocus}
            fullWidth
            required
            label="Lien iCal (.ics)"
            placeholder="https://… ou webcal://…"
            error={fieldState.invalid}
            helperText={
              fieldState.error?.message ??
              "Le lien d'export iCal fourni par votre ENT."
            }
            slotProps={{
              htmlInput: {
                inputMode: "url",
                spellCheck: false,
                autoCapitalize: "none",
              },
            }}
          />
        )}
      />
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            fullWidth
            label="Nom du calendrier"
            placeholder="Ex. L3 Informatique"
            error={fieldState.invalid}
            helperText={fieldState.error?.message}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
        )}
      />
      <Controller
        control={control}
        name="color"
        render={({ field }) => (
          <ColorSwatchesUI value={field.value} onChange={field.onChange} />
        )}
      />
      {formState.errors.root && (
        <Alert severity="error">{formState.errors.root.message}</Alert>
      )}
      <AppButton type="submit" loading={pending}>
        Importer le calendrier
      </AppButton>
    </Stack>
  )
}
