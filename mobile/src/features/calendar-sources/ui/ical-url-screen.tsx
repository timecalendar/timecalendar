import { router, Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import {
  Button,
  ErrorNotice,
  haptics,
  KeyboardSafeActionLayout,
  ListCell,
  ListSection,
  RootPage,
  TextField,
} from "@/design"
import {
  icalUrlErrorKey,
  normalizeCalendarUrl,
  useAddCalendar,
} from "@/features/calendar-sources/data"
import {
  useImportCreateFields,
  useProtectedImportRoute,
} from "@/features/onboarding"
import { recordUnknownError } from "@/firebase"
import { Spacing } from "@/theme"

import { showImportResult } from "./show-import-result"

// The support-report context for a failed attempt. Every field is optional and
// omitted when empty — the /feedback DTO carries only what is actually known.
interface FailedIcalAttempt {
  calendarUrl: string
  schoolId?: string
  schoolName?: string
  calendarName?: string
}

// The URL is posted to the server (POST /calendars), not parsed as .ics on the
// client, for Flutter parity.
//
// Two failure classes: an invalid URL (the client pre-filter returns a key) is
// recoverable and shown inline without being recorded, to keep the crash log
// free of typos; a failure of the create / token-resolve / durable upsert chain
// is recorded through @/firebase and surfaced with resubmission through Import.
//
// The form never unmounts while importing: Import turns busy in place, the
// field locks and the swipe back is held, so there is no full-screen flash
// between the form and the result. A server failure is an inline notice above
// the field (not in the sticky tray), and both outcomes carry a haptic.
// No Paste action: the app ships no clipboard module, and the system edit menu
// already pastes into the field.
export default function IcalUrlScreen() {
  const { t } = useTranslation()
  const { addCalendarFromUrl, isPending, isError } = useAddCalendar()
  // Institution + programme come from the ephemeral journey draft, not from the
  // persisted school selection: a durable selection would attribute an import
  // made weeks later to a school the student is no longer importing from. The
  // derivation stays total during guarded recovery, but no create action is
  // reachable without current completion.
  const importFields = useImportCreateFields()
  const legal = useProtectedImportRoute("ical", "/onboarding/ical-url")
  const [url, setUrl] = useState("")
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [failedAttempt, setFailedAttempt] = useState<FailedIcalAttempt | null>(
    null,
  )
  const [submitting, setSubmitting] = useState(false)
  const activeRef = useRef(true)
  const inFlightRef = useRef(false)

  useEffect(
    () => () => {
      activeRef.current = false
    },
    [],
  )

  if (!legal) return null

  const busy = submitting || isPending

  const report = () => {
    if (!failedAttempt) return
    router.push({
      pathname: "/feedback",
      params: { ...failedAttempt },
    })
  }

  const reportAction = failedAttempt
    ? {
        action: {
          testID: "ical-url-report",
          accessibilityRole: "link" as const,
          label: t("calendarSources.icalUrl.report"),
          onPress: report,
        },
      }
    : {}

  const submit = () => {
    if (inFlightRef.current) return
    // The same normalizer the QR route uses (G3-M5): webcal(s) is posted as
    // https, exactly as a scanned webcal QR code would be.
    const normalized = normalizeCalendarUrl(url)
    if (normalized.kind !== "valid") {
      // Recoverable client pre-filter miss — inline, no submit, no recordError.
      setErrorKey(icalUrlErrorKey(normalized))
      haptics.error()
      return
    }
    const calendarUrl = normalized.url
    setErrorKey(null)
    setFailedAttempt(null)
    const attempt: FailedIcalAttempt = {
      calendarUrl,
      ...(importFields.schoolId ? { schoolId: importFields.schoolId } : {}),
      ...(importFields.schoolName
        ? { schoolName: importFields.schoolName }
        : {}),
      ...(importFields.name ? { calendarName: importFields.name } : {}),
    }
    inFlightRef.current = true
    setSubmitting(true)
    void addCalendarFromUrl(calendarUrl, importFields)
      .then(() => {
        if (!activeRef.current) return
        haptics.success()
        showImportResult()
      })
      .catch((error: unknown) => {
        if (!activeRef.current) return
        // Genuine create / resolve / persist failure — record through the seam,
        // surface the error with Import still available. The draft and URL stay
        // untouched so the student can retry or switch to the QR route without
        // re-entering their institution and programme (design D9).
        recordUnknownError(error, "calendar-sources/ical-import")
        haptics.error()
        setFailedAttempt(attempt)
      })
      .finally(() => {
        inFlightRef.current = false
        if (activeRef.current) setSubmitting(false)
      })
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: t("calendarSources.icalUrl.title"),
          gestureEnabled: !busy,
        }}
      />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        testID="ical-url-content"
        lane="readable"
      >
        {() => (
          <KeyboardSafeActionLayout
            testID="ical-url-keyboard-layout"
            contentContainerStyle={styles.form}
            actions={
              <Button
                variant="filled"
                size="large"
                testID="ical-url-submit"
                accessibilityLabel={t("calendarSources.icalUrl.submitLabel")}
                label={t("calendarSources.icalUrl.submit")}
                onPress={submit}
                busy={busy}
              />
            }
          >
            {isError && !busy && (
              <ErrorNotice
                testID="ical-url-error"
                compact
                style={styles.notice}
                {...reportAction}
                message={t("calendarSources.icalUrl.serverError")}
              />
            )}

            <ListSection
              testID="ical-url-section"
              title={t("calendarSources.icalUrl.fieldLabel")}
              footer={t("calendarSources.icalUrl.helper")}
            >
              <ListCell testID="ical-url-cell">
                <TextField
                  testID="ical-url-input"
                  variant="grouped"
                  label=""
                  accessibilityLabel={t("calendarSources.icalUrl.fieldLabel")}
                  error={errorKey && t(errorKey)}
                  placeholder={t("calendarSources.icalUrl.placeholder")}
                  value={url}
                  onChangeText={(next) => {
                    setUrl(next)
                    if (errorKey !== null) {
                      setErrorKey(null)
                    }
                  }}
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  keyboardType="url"
                  inputMode="url"
                  textContentType="URL"
                  returnKeyType="go"
                  enablesReturnKeyAutomatically
                  submitBehavior="submit"
                  onSubmitEditing={submit}
                  disabled={busy}
                />
              </ListCell>
            </ListSection>
          </KeyboardSafeActionLayout>
        )}
      </RootPage>
    </>
  )
}

// The sections space themselves (ListSection's bottom margin), as in a
// SwiftUI Form; the layout's field gap would double it.
const styles = StyleSheet.create({
  form: { gap: 0 },
  notice: { marginBottom: Spacing.three },
})
