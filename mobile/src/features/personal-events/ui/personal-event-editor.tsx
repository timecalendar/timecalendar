import {
  changedEventFields,
  DEFAULT_EVENT_START_HOUR,
  type EventFormErrors,
  type EventFormValues,
  isEventFormDirty,
  validateEventForm,
  withStart,
} from "@timecalendar/client-core/events"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, Platform, StyleSheet } from "react-native"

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
  type PersonalEvent,
  useDateOfForm,
} from "@/features/personal-events/data"
import {
  NEW_FOR_MS,
  type PersonalEventEditFailure,
  usePersonalEventEdit,
} from "@/features/personal-events/edits"
import {
  buildEventFromForm,
  initialEventFormValues,
  nextHalfHour,
  useCreateEvent,
} from "@/features/personal-events/form"
import { ResponsiveContentWidths, Spacing } from "@/theme"

import { useShareFormSheet } from "./form-sheet"
import {
  PersonalEventFields,
  type UpdateEventFormValue,
} from "./personal-event-fields"
import { repeatProblem } from "./repeat/repeat-form-words"
import { useFormRepeat, useIsOnlyThisDate } from "./repeat/use-form-repeat"
import { useCloseSheet } from "./use-close-route"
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
async function whileSaving<T>(
  setSaving: (saving: boolean) => void,
  work: () => Promise<T>,
): Promise<T> {
  setSaving(true)
  try {
    return await work()
  } finally {
    setSaving(false)
  }
}

/** What another device did to the event of the form. */
function changeKey(shown: DateOfForm | null) {
  if (shown?.isDeleted)
    return shown.hasOtherDates
      ? "personalEvents.form.goneAloneHelp"
      : "personalEvents.form.goneHelp"
  return shown?.isGone ? "personalEvents.changedElsewhere" : undefined
}

type ChangeKey = ReturnType<typeof changeKey>

/** Why the form is still there once the student saved or deleted, or what changed. */
function failureKey(
  notCreated: ReturnType<typeof useCreateEvent>["failure"],
  failure: PersonalEventEditFailure | null,
  change: ChangeKey,
) {
  if (notCreated === "failed") return "personalEvents.form.error.saveFailed"
  if (change && change !== "personalEvents.changedElsewhere") return change
  if (notCreated === "changed" || failure?.reason === "changed")
    return "personalEvents.scope.eventChanged"
  if (change) return change
  if (!failure) return undefined
  return failure.deed === "remove"
    ? "personalEvents.form.error.deleteFailed"
    : "personalEvents.form.error.saveFailed"
}

/**
 * An event that could not be added is about the date as it was then: once another device
 * changes that date, what it did is what the student must know.
 */
function useFailure(
  notCreated: ReturnType<typeof useCreateEvent>["failure"],
  failure: PersonalEventEditFailure | null,
  shown: DateOfForm | null,
) {
  const change = changeKey(shown)
  const [added, setAdded] = useState<{
    change: ChangeKey
    isOver: boolean
  } | null>(null)
  if (added && !added.isOver && added.change !== change)
    setAdded({ change, isOver: true })
  const isOver = notCreated === "failed" && added?.isOver === true
  return {
    failed: failureKey(isOver ? null : notCreated, failure, change),
    onAdded: (lost: DateOfForm | null) =>
      setAdded({ change: changeKey(lost), isOver: false }),
  }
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
  // A second press on a question, or on what refused to save, is not for the form.
  const refusedAt = useRef(0)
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
  const { failed, onAdded } = useFailure(creation.failure, failure, shown)
  const dirty =
    isEventFormDirty(values, initial) || repeat?.form.isChanged === true
  const closeSheet = useCloseSheet()
  const guard = useDiscardChangesGuard({
    dirty,
    busy: saving,
    close: closeSheet,
  })
  useShareFormSheet({ repeat, isLocked: dirty || saving, isSaving: saving })

  const update: UpdateEventFormValue = (key, value) => {
    setValues((previous) =>
      key === "startsAt"
        ? withStart(previous, value as Date)
        : { ...previous, [key]: value },
    )
  }

  /** The student was told that nothing is left of `lost`, and adds it again. */
  async function add(lost: DateOfForm | null) {
    const event = buildEventFromForm(values, repeat?.form.created)
    // Picked once the other dates are known to be there, a rule is another series.
    const isWithItsSeries = event.repeat !== undefined && !lost?.isNewEvent
    isDone.current = true
    const outcome = await whileSaving(setSaving, () =>
      creation.create(
        event,
        lost ? { ...lost.date, zone: displayZone, isWithItsSeries } : undefined,
      ),
    )
    isDone.current = outcome === "saved"
    onAdded(lost)
    return outcome
  }

  /** Unless this says "saved", the form stays with all that is typed. */
  async function save() {
    if (!shown || shown.isDeleted) return add(shown)
    const rule = repeat?.form.edit
    const isChanged =
      rule !== undefined ||
      Object.keys(changedEventFields(values, initial)).length > 0
    // What is away cannot be saved, and the form says so rather than close.
    if (!isChanged && !shown.isAway) {
      isDone.current = true
      return "saved"
    }
    return start({
      date: shown.date,
      title: initial.title,
      edit: {
        do: "change",
        form: { opened: initial, saved: values },
        ...(rule !== undefined && { repeat: rule }),
      },
      onWrite: rule === null ? haptics.warning : undefined,
    })
  }

  /** What is wrong shows in the form, and is said aloud. */
  function canSave() {
    const found = validateEventForm(values)
    setErrors(found)
    const problem =
      repeat && repeatProblem(repeat.form, { t, locale, zone: displayZone })
    if (problem) AccessibilityInfo.announceForAccessibility(problem)
    return !found.title && !found.range && !problem
  }

  async function onSave() {
    if (isDone.current || Date.now() - refusedAt.current < NEW_FOR_MS) return
    if (!canSave()) return haptics.error()
    const outcome = await save()
    if (outcome === "saved") {
      isDone.current = true
      haptics.success()
      guard.allowLeave()
      closeSheet()
      return
    }
    refusedAt.current = Date.now()
    if (outcome !== "cancelled") haptics.error()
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
      // The details under the form would say that the event does not exist.
      closeSheet(openedFromEventDetails ? 2 : 1)
    } else if (outcome !== "cancelled") haptics.error()
  }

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
