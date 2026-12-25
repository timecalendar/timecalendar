import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { zodResolver } from "@hookform/resolvers/zod"
import { type Ref, useId, useMemo, useRef, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"
import {
  isEventFormDirty,
  type EventFormValues,
  type EventTime,
} from "@timecalendar/client-core/events"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import type { FormHelpers } from "../../types"
import { endAfterStart } from "./dateTimeText"
import { DiscardChangesSheetUI } from "./DiscardChangesSheetUI"
import { createEventFormSchema, isInvalidDate } from "./eventFormSchema"
import { PersonalEventFields } from "./PersonalEventFields"
import type { SheetPage } from "./useSeriesQuestion"

export type PersonalEventFormSheetProps = {
  open: boolean
  mode: "new" | "edit"
  /** Read once: what is typed stays when the event changes behind the form. */
  initialValues: EventFormValues
  /** The event was removed elsewhere since the form opened. */
  gone?: boolean
  /** Whether these hours leave the other dates of the series as they are. */
  isOnlyThisDate?: (time: EventTime) => boolean
  /** What is asked before the form is saved, in its place. */
  question?: SheetPage | null
  saveRef?: Ref<HTMLButtonElement>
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
  isOnlyThisDate,
  question = null,
  saveRef,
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
    formState: { errors, isSubmitted, isSubmitting },
  } = useForm<EventFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  })

  const [startsAt, endsAt] = useWatch({ control, name: ["startsAt", "endsAt"] })
  const isAlone =
    !isInvalidDate(startsAt) &&
    endsAt > startsAt &&
    isOnlyThisDate?.({ startsAt, endsAt }) === true

  const requestClose = () => {
    if (isEventFormDirty(getValues(), initial)) setAsksToDiscard(true)
    else onClose()
  }

  const checkTime = () => void trigger(["startsAt", "endsAt"])

  const changeTime = (field: "startsAt" | "endsAt", value: Date) => {
    if (field === "startsAt" && !isInvalidDate(value)) {
      const before = { ...getValues(), startsAt: lastStart.current }
      setValue("endsAt", endAfterStart(before, value))
      lastStart.current = value
    }
    setValue(field, value)
    if (isSubmitted || errors.endsAt) checkTime()
  }

  return (
    <>
      <ResponsiveSheet
        open={open}
        onClose={question ? question.onBack : requestClose}
        width={520}
        // The title that is typed is the one to read.
        quietTitle={!question}
        title={
          question ? question.title : t(`personalEvents.form.${mode}Title`)
        }
        actions={
          question ? (
            question.actions
          ) : (
            <SheetAnswers
              cancel={
                <AppButton variant="text" onClick={requestClose}>
                  {t("personalEvents.form.cancel")}
                </AppButton>
              }
            >
              <AppButton
                ref={saveRef}
                type="submit"
                form={formId}
                disabled={isSubmitting}
              >
                {t("personalEvents.form.save")}
              </AppButton>
            </SheetAnswers>
          )
        }
      >
        {question?.children}
        {/* Still there under the question: what is typed is not lost. */}
        <Box hidden={question !== null}>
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
              onChangeTime={changeTime}
              onEndsSameDay={checkTime}
              timeNote={isAlone ? t("personalEvents.form.onlyThisDate") : null}
            />
          </Stack>
        </Box>
      </ResponsiveSheet>
      <DiscardChangesSheetUI
        open={open && asksToDiscard}
        onKeep={() => setAsksToDiscard(false)}
        onDiscard={onClose}
      />
    </>
  )
}
