import {
  changedEventFields,
  DEFAULT_EVENT_START_HOUR,
  type EventFormErrors,
  type EventFormValues,
  isEventFormDirty,
  validateEventForm,
  withStart,
} from "@timecalendar/client-core/events"
import { router } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet } from "react-native"

import { SheetHeader } from "@/components/chrome"
import { haptics, KeyboardSafeActionLayout, pageBlockStyle } from "@/design"
import { AccountItemNotice } from "@/features/account/ui/trouble/item-notice"
import {
  type AppLocale,
  atHourInZone,
  dayKey,
  dayKeyToDate,
} from "@/features/calendar/data"
import {
  type DateOfForm,
  isDateLeft,
  type PersonalEvent,
  useDateOfForm,
} from "@/features/personal-events/data"
import {
  type PersonalEventEditFailure,
  usePersonalEventEdit,
} from "@/features/personal-events/edits"
import {
  buildEventFromForm,
  initialEventFormValues,
  nextHalfHour,
  useCreateEvent,
} from "@/features/personal-events/form"
import { recordUnknownError } from "@/firebase"
import { ResponsiveContentWidths, Spacing } from "@/theme"

import { useShareFormSheet } from "./form-sheet"
import { leaveAfterDelete } from "./leave-after-delete"
import {
  PersonalEventFields,
  type UpdateEventFormValue,
} from "./personal-event-fields"
import { useFormRepeat, useIsOnlyThisDate } from "./repeat/use-form-repeat"
import { useDiscardChangesGuard } from "./use-discard-changes-guard"

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export type PersonalEventFormPrefill = {
  readonly title?: string | undefined
  readonly dayKey?: string | undefined
}

function resolvePrefillStart(
  prefillDay: string | undefined,
  now: Date,
  zone: string,
): Date | undefined {
  if (prefillDay === undefined || !DAY_KEY_PATTERN.test(prefillDay)) {
    return undefined
  }
  const dayStart = dayKeyToDate(prefillDay, zone)
  if (
    Number.isNaN(dayStart.getTime()) ||
    dayKey(dayStart, zone) !== prefillDay
  ) {
    return undefined
  }
  if (dayKey(now, zone) === prefillDay) {
    const start = nextHalfHour(now, zone)
    if (dayKey(start, zone) === prefillDay) return start
  }
  return atHourInZone(dayStart, DEFAULT_EVENT_START_HOUR, zone)
}

/** Not in the screen: the React Compiler does not take a try/finally in a component. */
async function whileSaving(
  setSaving: (saving: boolean) => void,
  work: () => Promise<boolean>,
): Promise<boolean> {
  setSaving(true)
  try {
    return await work()
  } finally {
    setSaving(false)
  }
}

/**
 * Whether this form is the only one that has its event. The student has to be told first:
 * what the database says since is no reason to add an event without a word.
 */
function isNothingLeft(shown: DateOfForm, zone: string): boolean {
  if (!shown.isDeleted) return false
  try {
    // Asked again now: an undo elsewhere can have put it back a moment ago.
    return !isDateLeft(shown.date, zone)
  } catch (error) {
    recordUnknownError(error, "Failed to read personal event")
    return false
  }
}

/** Why the form is still there once the student saved or deleted, or what changed. */
function failureKey(
  isCreateFailed: boolean,
  failure: PersonalEventEditFailure | null,
  shown: DateOfForm | null,
) {
  if (isCreateFailed) return "personalEvents.form.error.saveFailed"
  if (shown?.isDeleted)
    return shown.hasOtherDates
      ? "personalEvents.form.goneAloneHelp"
      : "personalEvents.form.goneHelp"
  if (failure?.reason === "changed") return "personalEvents.scope.eventChanged"
  if (shown?.isGone) return "personalEvents.changedElsewhere"
  if (!failure) return undefined
  return failure.deed === "remove"
    ? "personalEvents.form.error.deleteFailed"
    : "personalEvents.form.error.saveFailed"
}

type PersonalEventEditorProps = {
  /** The form was pushed from the event's details screen (its Edit action). */
  openedFromEventDetails?: boolean
  existing: PersonalEvent | undefined
  /** Optional initial title/day when creating a new event (e.g. block study time). */
  prefill?: PersonalEventFormPrefill | undefined
  locale: AppLocale
  displayZone: string
  /** The clock a new event's default start is rounded from (tests pin it). */
  now?: () => Date
}

// The modal editor (Apple Calendar's New Event sheet, the M3 full-screen
// dialog): Cancel and Save live in the native header, the fields scroll alone so
// the focused one is kept above the keyboard, and Delete is the calm last row of
// an existing event.
export function PersonalEventEditor({
  openedFromEventDetails = false,
  existing,
  prefill,
  locale,
  displayZone,
  now = () => new Date(),
}: PersonalEventEditorProps) {
  const { t } = useTranslation()
  const [initial] = useState<EventFormValues>(() => {
    const currentNow = now()
    const base = initialEventFormValues(existing, {
      now: currentNow,
      zone: displayZone,
    })
    if (existing !== undefined || prefill === undefined) return base
    const prefillStart = resolvePrefillStart(
      prefill.dayKey,
      currentNow,
      displayZone,
    )
    const timed =
      prefillStart !== undefined ? withStart(base, prefillStart) : base
    const title = prefill.title?.trim()
    return title !== undefined && title.length > 0 ? { ...timed, title } : timed
  })
  const [values, setValues] = useState<EventFormValues>(initial)
  const [errors, setErrors] = useState<EventFormErrors>({})
  const [saving, setSaving] = useState(false)
  // A double tap lands both presses before `saving` re-renders, and nothing more is
  // taken once the form closes. An edit has its own lock, while it asks and writes.
  const isDone = useRef(false)
  const creation = useCreateEvent()
  const { startsAt, endsAt } = values
  const time = { startsAt, endsAt }
  const shown = useDateOfForm(existing, displayZone)
  const repeat = useFormRepeat({
    shown,
    opened: initial,
    time,
    zone: displayZone,
  })
  const isOnlyThisDate = useIsOnlyThisDate(
    { shown, opened: initial, time },
    repeat?.form.edit,
  )
  const { start, question, failure } = usePersonalEventEdit({ shown })
  const dirty =
    isEventFormDirty(values, initial) || repeat?.form.isChanged === true
  const guard = useDiscardChangesGuard({ dirty, busy: saving })
  useShareFormSheet(repeat, dirty || saving)

  const update: UpdateEventFormValue = (key, value) => {
    setValues((previous) =>
      key === "startsAt"
        ? withStart(previous, value as Date)
        : { ...previous, [key]: value },
    )
  }

  /** Unless this says "saved", the form stays with all that is typed. */
  async function save() {
    if (!shown || isNothingLeft(shown, displayZone)) {
      isDone.current = true
      const isCreated = await whileSaving(setSaving, () =>
        creation.create(buildEventFromForm(values)),
      )
      isDone.current = isCreated
      return isCreated ? "saved" : "failed"
    }
    const changes = changedEventFields(values, initial)
    if (Object.keys(changes).length === 0) {
      isDone.current = true
      return "saved"
    }
    return start({
      date: shown.date,
      title: initial.title,
      edit: { do: "change", form: { opened: initial, saved: values } },
    })
  }

  async function onSave() {
    if (isDone.current) return
    const found = validateEventForm(values)
    setErrors(found)
    if (found.title || found.range) {
      haptics.error()
      return
    }
    const outcome = await save()
    if (outcome === "saved") {
      isDone.current = true
      haptics.success()
      guard.allowLeave()
      router.back()
    } else if (outcome !== "cancelled") haptics.error()
  }

  async function onDelete({ date }: DateOfForm) {
    if (isDone.current) return
    const outcome = await start({
      // The day of this form: a deletion without a question must be on it.
      date: { ...date, startsAt: initial.startsAt },
      title: initial.title,
      edit: { do: "delete" },
      onWrite: haptics.warning,
    })
    if (outcome === "saved") {
      isDone.current = true
      haptics.success()
      guard.allowLeave()
      leaveAfterDelete(openedFromEventDetails)
    } else if (outcome !== "cancelled") haptics.error()
  }

  const failed = failureKey(creation.failed, failure, shown)

  return (
    <>
      <SheetHeader
        testID="personal-event"
        cancel={{
          label: t("personalEvents.form.cancel"),
          onPress: guard.requestClose,
          disabled: saving,
        }}
        save={{
          label: t("personalEvents.form.save"),
          onPress: () => void onSave(),
          disabled: values.title.trim().length === 0 || saving,
        }}
        loading={saving}
        dismissDisabled={dirty || saving}
      />
      <KeyboardSafeActionLayout
        testID="personal-event-form-responsive-owner"
        contentContainerStyle={
          Platform.OS === "ios" ? styles.sheet : styles.edgeToEdge
        }
      >
        <PersonalEventFields
          values={values}
          errors={errors}
          failure={failed && t(failed)}
          notice={
            existing === undefined ? null : (
              <AccountItemNotice
                item={{ kind: "personalEvent", id: existing.uid }}
                style={[
                  pageBlockStyle,
                  Platform.OS === "android" && styles.noticeInPage,
                ]}
              />
            )
          }
          isOnlyThisDate={isOnlyThisDate}
          repeat={repeat}
          autoFocusTitle={existing === undefined && initial.title.length === 0}
          locale={locale}
          displayZone={displayZone}
          update={update}
          onDelete={
            shown && !shown.isDeleted ? () => void onDelete(shown) : undefined
          }
          busy={saving}
          t={t}
        />
      </KeyboardSafeActionLayout>
      {question}
    </>
  )
}

const styles = StyleSheet.create({
  // The margin of the cards in a sheet of the system, under the buttons of its bar.
  sheet: {
    maxWidth: ResponsiveContentWidths.readable + 2 * Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
  // The lines between the groups of Material run across the page.
  edgeToEdge: { paddingTop: 0, paddingHorizontal: 0 },
  noticeInPage: { marginTop: Spacing.two, marginHorizontal: Spacing.three },
})
