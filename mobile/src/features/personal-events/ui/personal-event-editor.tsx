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
import type { PersonalEvent } from "@/features/personal-events/data"
import {
  buildEventFromForm,
  initialEventFormValues,
  nextHalfHour,
  useSaveEvent,
} from "@/features/personal-events/form"
import { ResponsiveContentWidths, Spacing } from "@/theme"

import {
  PersonalEventFields,
  type UpdateEventFormValue,
} from "./personal-event-fields"
import { useDiscardChangesGuard } from "./use-discard-changes-guard"
import { usePersonalEventDeleteConfirmation } from "./use-personal-event-delete-confirmation"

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
  // A double tap lands both presses before `saving` re-renders.
  const saveInFlight = useRef(false)
  const save = useSaveEvent()
  const deletion = usePersonalEventDeleteConfirmation(existing, {
    openedFromEventDetails,
    // Called after the delete resolves, long after `guard` below exists.
    beforeLeave: () => guard.allowLeave(),
  })
  const busy = saving || deletion.isDeleting
  const dirty = isEventFormDirty(values, initial)
  const guard = useDiscardChangesGuard({ dirty, busy })

  const update: UpdateEventFormValue = (key, value) => {
    setValues((previous) =>
      key === "startsAt"
        ? withStart(previous, value as Date)
        : { ...previous, [key]: value },
    )
  }

  async function onSave() {
    if (busy || saveInFlight.current) return
    const found = validateEventForm(values)
    setErrors(found)
    if (found.title || found.range) {
      haptics.error()
      return
    }
    saveInFlight.current = true
    setSaving(true)
    const write =
      existing === undefined
        ? save.create(buildEventFromForm(values))
        : save.change(existing, changedEventFields(values, initial))
    const saved = await write.finally(() => {
      saveInFlight.current = false
      setSaving(false)
    })
    if (saved) {
      haptics.success()
      guard.allowLeave()
      router.back()
      return
    }
    haptics.error()
  }

  const failure = save.failed
    ? t("personalEvents.form.error.saveFailed")
    : deletion.deleteFailed
      ? t("personalEvents.form.error.deleteFailed")
      : undefined

  return (
    <>
      <SheetHeader
        testID="personal-event"
        cancel={{
          label: t("personalEvents.form.cancel"),
          onPress: guard.requestClose,
          disabled: busy,
        }}
        save={{
          label: t("personalEvents.form.save"),
          onPress: () => void onSave(),
          disabled: values.title.trim().length === 0 || busy,
        }}
        loading={saving}
        dismissDisabled={dirty || busy}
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
          failure={failure}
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
          autoFocusTitle={existing === undefined && initial.title.length === 0}
          locale={locale}
          displayZone={displayZone}
          update={update}
          onDelete={existing === undefined ? undefined : deletion.requestDelete}
          busy={busy}
          t={t}
        />
      </KeyboardSafeActionLayout>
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
