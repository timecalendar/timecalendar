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
  type RepeatForm,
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
import { type EventRepeating, useFormRepeat } from "./useFormRepeat"
import {
  refuseHeldEnter,
  refuseHeldEnterInFields,
  useSaveGuard,
} from "./useSaveGuard"
import type { SheetPage } from "./useSeriesQuestion"

const NOTICES = {
  changed: "personalEvents.changedElsewhere",
  gone: "personalEvents.form.goneHelp",
  /** Its series is still there. */
  goneAlone: "personalEvents.form.goneAloneHelp",
} as const
export type FormNotice = keyof typeof NOTICES

export type PersonalEventFormSheetProps = {
  open: boolean
  mode: "new" | "edit"
  /**
   * What is typed stays when the event changes behind the form. Another day of the start
   * takes the place of the one before, unless the student typed one.
   */
  initialValues: EventFormValues
  /** What became of the event elsewhere since the form opened. */
  notice?: FormNotice | null
  /** Its series was there without it since: how it repeats starts again. */
  isNewEvent?: boolean
  /** Whether these changes leave the other dates of the series as they are. */
  isOnlyThisDate?: (time: EventTime, repeat: RepeatForm["edit"]) => boolean
  /** How the event repeats. Null while there is nothing to show of it. */
  repeating?: EventRepeating | null
  /** What is asked before the form is saved, in its place. */
  question?: SheetPage | null
  saveRef?: Ref<HTMLButtonElement>
  onSubmit: (
    values: EventFormValues,
    helpers: FormHelpers<EventFormValues>,
    /** Null while the form shows nothing of it. */
    repeat: RepeatForm | null,
    /** The day that another one was typed over: the event can be on that one since. */
    replacedDay: Date | null,
  ) => Promise<void>
  onClose: () => void
}

/** The form of a personal event, in a sheet that asks before losing it. */
export function PersonalEventFormSheet({
  open,
  mode,
  initialValues: initial,
  notice = null,
  isNewEvent = false,
  isOnlyThisDate,
  repeating = null,
  question = null,
  saveRef,
  onSubmit,
  onClose,
}: PersonalEventFormSheetProps) {
  const { t } = useTranslation("calendar")
  const formId = useId()
  const schema = useMemo(() => createEventFormSchema(t), [t])
  const [asksToDiscard, setAsksToDiscard] = useState(false)
  const replacedDay = useRef<Date | null>(null)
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
  const repeat = useFormRepeat({
    repeating,
    initial,
    time: { startsAt, endsAt },
    isNewEvent,
    formId,
    showsErrors: isSubmitted,
  })
  const page = question ?? repeat.pageFor(getValues("title"))
  const isAlone =
    !isInvalidDate(startsAt) &&
    endsAt > startsAt &&
    isOnlyThisDate?.({ startsAt, endsAt }, repeat.form?.edit) === true

  const guard = useSaveGuard(question !== null || asksToDiscard)
  const requestClose = () => {
    const isRepeatChanged = repeat.form?.isChanged === true
    if (isRepeatChanged || isEventFormDirty(getValues(), initial))
      setAsksToDiscard(true)
    else onClose()
  }

  const submit = async (values: EventFormValues) => {
    const read = repeat.readWith(values)
    if (read?.error) return repeat.focusError()
    await onSubmit(values, { setError, reset }, read, replacedDay.current)
    guard.wait()
  }

  const checkTime = () => void trigger(["startsAt", "endsAt"])

  const changeTime = (time: EventTime, typedOver: Date | null) => {
    replacedDay.current = typedOver
    setValue("startsAt", time.startsAt)
    setValue("endsAt", time.endsAt)
    if (isSubmitted || errors.startsAt || errors.endsAt) checkTime()
  }

  return (
    <>
      <ResponsiveSheet
        open={open}
        onClose={page ? page.onBack : requestClose}
        width={544}
        // The title that is typed is the one to read.
        quietTitle={!page}
        title={page ? page.title : t(`personalEvents.form.${mode}Title`)}
        {...(page?.subtitle !== undefined && { subtitle: page.subtitle })}
        actions={
          page ? (
            page.actions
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
                onKeyDown={refuseHeldEnter}
              >
                {t("personalEvents.form.save")}
              </AppButton>
            </SheetAnswers>
          )
        }
      >
        {page?.children}
        {/* Still there under the page: what is typed is not lost. */}
        <Box hidden={page !== null}>
          <Stack
            component="form"
            id={formId}
            spacing={4}
            noValidate
            onKeyDown={refuseHeldEnterInFields}
            onSubmit={(event) => {
              if (guard.takes(event)) void handleSubmit(submit)(event)
            }}
            sx={{ pt: 1.5, pb: 2 }}
          >
            {notice && <Alert severity="warning">{t(NOTICES[notice])}</Alert>}
            <PersonalEventFields
              control={control}
              day={initial.startsAt}
              onChangeTime={changeTime}
              onEndsSameDay={checkTime}
              timeNote={isAlone ? t("personalEvents.form.onlyThisDate") : null}
              repeat={repeat.fields}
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
