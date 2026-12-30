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
import { AppButton } from "@timecalendar/design/components"
import { CALENDAR_COLORS } from "../../store/workspaceDefaults"
import type { FormHelpers } from "../../types"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { ColorSwatchesUI } from "./ColorSwatchesUI"

const createSchema = (t: TFunction<"calendar">) =>
  z.object({
    // Any other mistake gets its own explanation from the API.
    url: z.string().trim().min(1, t("addCalendar.ical.emptyUrl")),
    name: z
      .string()
      .trim()
      .max(CALENDAR_NAME_MAX_LENGTH, t("addCalendar.nameMax")),
    color: z.enum(CALENDAR_COLORS),
  })

type Schema = ReturnType<typeof createSchema>
export type IcalFormValues = z.output<Schema>
export type IcalFormFields = z.input<Schema>

export type IcalFormProps = {
  pending: boolean
  autoFocus?: boolean
  /** A calendar added again keeps its name and its colour. */
  linkOnly?: boolean
  onSubmit: (
    values: IcalFormValues,
    helpers: FormHelpers<IcalFormFields>,
  ) => void
}

/** An iCal (.ics) link, a name and a colour for the new calendar. */
export function IcalForm({
  pending,
  autoFocus = true,
  linkOnly = false,
  onSubmit,
}: IcalFormProps) {
  const { t } = useTranslation("calendar")
  const schema = useMemo(() => createSchema(t), [t])
  const { control, handleSubmit, setError, reset, formState } = useForm<
    IcalFormFields,
    unknown,
    IcalFormValues
  >({
    resolver: zodResolver(schema),
    // The field has the focus at first: leaving it empty is not a mistake.
    mode: "onSubmit",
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
          <CalendarTextFieldUI
            {...field}
            autoFocus={autoFocus}
            fullWidth
            required
            label={t("addCalendar.ical.urlLabel")}
            placeholder={t("addCalendar.ical.urlPlaceholder")}
            error={fieldState.invalid}
            helperText={
              fieldState.error?.message ?? t("addCalendar.ical.urlHelper")
            }
            slotProps={{
              htmlInput: {
                inputMode: "url",
                readOnly: pending,
                spellCheck: false,
                autoCapitalize: "none",
              },
            }}
          />
        )}
      />
      {!linkOnly && (
        <>
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <CalendarTextFieldUI
                {...field}
                fullWidth
                label={t("addCalendar.ical.nameLabel")}
                placeholder={t("addCalendar.ical.namePlaceholder")}
                error={fieldState.invalid}
                helperText={fieldState.error?.message}
                slotProps={{
                  htmlInput: {
                    maxLength: CALENDAR_NAME_MAX_LENGTH,
                    readOnly: pending,
                  },
                }}
              />
            )}
          />
          <Controller
            control={control}
            name="color"
            render={({ field }) => (
              <ColorSwatchesUI
                value={field.value}
                onChange={field.onChange}
                disabled={pending}
              />
            )}
          />
        </>
      )}
      {formState.errors.root && (
        <Alert severity="error">{formState.errors.root.message}</Alert>
      )}
      <AppButton type="submit" loading={pending}>
        {t("addCalendar.ical.submit")}
      </AppButton>
    </Stack>
  )
}
