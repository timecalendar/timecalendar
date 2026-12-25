import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import { zodResolver } from "@hookform/resolvers/zod"
import { useId, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import {
  isEventFormDirty,
  withStart,
  type EventFormValues,
} from "@timecalendar/client-core/events"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import type { FormHelpers } from "../../types"
import { DiscardChangesSheetUI } from "./DiscardChangesSheetUI"
import { createEventFormSchema, isInvalidDate } from "./eventFormSchema"
import { PersonalEventFields } from "./PersonalEventFields"

export type PersonalEventFormSheetProps = {
  open: boolean
  mode: "new" | "edit"
  /** Read once: what is typed stays when the event changes behind the form. */
  initialValues: EventFormValues
  /** The event was removed elsewhere since the form opened. */
  gone?: boolean
  onSubmit: (
    values: EventFormValues,
    helpers: FormHelpers<EventFormValues>,
  ) => Promise<void>
  onClose: () => void
}

/** The form of a personal event, in a sheet that asks before losing it. */
export function PersonalEventFormSheet({
  open,
  mode,
  initialValues,
  gone = false,
  onSubmit,
  onClose,
}: PersonalEventFormSheetProps) {
  const { t } = useTranslation("calendar")
  const formId = useId()
  const schema = useMemo(() => createEventFormSchema(t), [t])
  const [initial] = useState(initialValues)
  const [asksToDiscard, setAsksToDiscard] = useState(false)
  const lastStart = useRef(initial.startsAt)
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    reset,
    trigger,
    formState: { isSubmitted, isSubmitting },
  } = useForm<EventFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  })

  const requestClose = () => {
    if (isEventFormDirty(getValues(), initial)) setAsksToDiscard(true)
    else onClose()
  }

  const changeTime = (field: "startsAt" | "endsAt", value: Date) => {
    if (field === "startsAt" && !isInvalidDate(value)) {
      const before = { ...getValues(), startsAt: lastStart.current }
      setValue("endsAt", withStart(before, value).endsAt)
      lastStart.current = value
    }
    setValue(field, value)
    if (isSubmitted) void trigger(["startsAt", "endsAt"])
  }

  return (
    <>
      <ResponsiveSheet
        open={open}
        onClose={requestClose}
        width={480}
        title={t(`personalEvents.form.${mode}Title`)}
        actions={
          <SheetAnswers
            cancel={
              <AppButton variant="text" onClick={requestClose}>
                {t("personalEvents.form.cancel")}
              </AppButton>
            }
          >
            <AppButton type="submit" form={formId} disabled={isSubmitting}>
              {t("personalEvents.form.save")}
            </AppButton>
          </SheetAnswers>
        }
      >
        <Stack
          component="form"
          id={formId}
          spacing={4}
          noValidate
          onSubmit={(event) =>
            void handleSubmit((values) =>
              onSubmit(values, { setError, reset }),
            )(event)
          }
          sx={{ pt: 1.5, pb: 2 }}
        >
          {gone && (
            <Alert severity="warning">
              {t("personalEvents.form.goneHelp")}
            </Alert>
          )}
          <PersonalEventFields
            control={control}
            initialColor={initial.color}
            focusTitle={mode === "new"}
            onChangeTime={changeTime}
          />
        </Stack>
      </ResponsiveSheet>
      <DiscardChangesSheetUI
        open={open && asksToDiscard}
        onKeep={() => setAsksToDiscard(false)}
        onDiscard={onClose}
      />
    </>
  )
}
