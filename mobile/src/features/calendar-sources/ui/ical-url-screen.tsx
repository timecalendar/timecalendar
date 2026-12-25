import { isSecret } from "@timecalendar/client-core/import-recovery"
import { router, Stack } from "expo-router"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  ErrorNotice,
  KeyboardSafeActionLayout,
  ListCell,
  ListSection,
  pageBlockStyle,
  RootPage,
  TextField,
  type TextFieldRef,
} from "@/design"
import {
  useImportCreateFields,
  useProtectedImportRoute,
} from "@/features/onboarding"
import { Spacing } from "@/theme"

import { openStatusPage, reportImport } from "./import-support"
import { useLinkField } from "./use-link-field"
import { useLinkImport } from "./use-link-import"

// The URL is posted to the server (POST /calendars), not parsed as .ics on the
// client, for Flutter parity.
//
// Two failure classes. A link that gives no calendar is a normal part of the
// journey: the repair step says what it is and how to find the right one. A
// failure of TimeCalendar or of the network is recorded, and shown above the
// field with Import still available.
//
// The form never unmounts while importing: Import turns busy in place, the
// field locks and the swipe back is held, so there is no full-screen flash
// between the form and the result.
//
// The student comes with the link in the clipboard: while the field is empty,
// the main button pastes it and starts the import.
export default function IcalUrlScreen() {
  const { t } = useTranslation()
  // Institution + programme come from the ephemeral journey draft, not from the
  // persisted school selection: a durable selection would attribute an import
  // made weeks later to a school the student is no longer importing from.
  const importFields = useImportCreateFields()
  const legal = useProtectedImportRoute("ical", "/onboarding/ical-url")
  const { start, pending, brokenUrl } = useLinkImport({
    onNoCalendar: ({ reason }) => {
      // A code that opens the account of the student is never kept.
      if (isSecret(reason)) field.clear()
      router.push("/onboarding/repair-link")
    },
  })

  const input = useRef<TextFieldRef>(null)
  const field = useLinkField({
    onSubmit: start,
    onRefused: () => input.current?.focus(),
  })

  if (!legal) return null

  return (
    <>
      <Stack.Screen
        options={{
          title: t("calendarSources.icalUrl.title"),
          gestureEnabled: !pending,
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
            actions={
              <Button
                {...field.button}
                variant="filled"
                size="large"
                testID="ical-url-submit"
                busy={pending || field.button.busy}
              />
            }
          >
            {brokenUrl !== null && !pending && (
              <View style={[pageBlockStyle, styles.errorBlock]}>
                <ErrorNotice
                  testID="ical-url-error"
                  compact
                  action={{
                    testID: "ical-url-report",
                    accessibilityRole: "link",
                    accessibilityHint: t("calendarSources.icalUrl.reportHint"),
                    label: t("calendarSources.icalUrl.report"),
                    onPress: () => reportImport(brokenUrl, importFields),
                  }}
                  message={t("calendarSources.icalUrl.serverError")}
                />
                <Button
                  variant="text"
                  size="small"
                  testID="ical-url-check-status"
                  accessibilityRole="link"
                  accessibilityHint={t(
                    "calendarSources.importFailure.checkStatusHint",
                  )}
                  label={t("calendarSources.importFailure.checkStatus")}
                  icon={{ ios: "arrow.up.right", android: "open_in_new" }}
                  iconPosition="trailing"
                  onPress={() => void openStatusPage()}
                  style={styles.statusButton}
                />
              </View>
            )}

            <ListSection
              testID="ical-url-section"
              title={t("calendarSources.icalUrl.fieldLabel")}
              footer={t("calendarSources.icalUrl.helper")}
            >
              <ListCell testID="ical-url-cell">
                <TextField
                  ref={input}
                  testID="ical-url-input"
                  variant="grouped"
                  label=""
                  accessibilityLabel={t("calendarSources.icalUrl.fieldLabel")}
                  error={field.error}
                  placeholder={t("calendarSources.icalUrl.placeholder")}
                  value={field.link}
                  onChangeText={field.change}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  keyboardType="url"
                  inputMode="url"
                  textContentType="URL"
                  returnKeyType="go"
                  enablesReturnKeyAutomatically
                  submitBehavior="submit"
                  onSubmitEditing={field.submit}
                  disabled={pending}
                />
              </ListCell>
            </ListSection>
          </KeyboardSafeActionLayout>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  errorBlock: { gap: Spacing.one },
  statusButton: { alignSelf: "flex-start" },
})
