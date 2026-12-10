import { router, Stack, useLocalSearchParams } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, StyleSheet } from "react-native"

import { SheetHeader } from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  KeyboardSafeActionLayout,
  ListCell,
  ListSection,
  RootPage,
  TextField,
  type TextFieldRef,
} from "@/design"
import {
  getRememberedEmail,
  setRememberedEmail,
  useSendFeedback,
} from "@/features/feedback/data"
import {
  type FeedbackFormErrors,
  validateFeedbackForm,
} from "@/features/feedback/form"
import { Spacing } from "@/theme"

import { useFeedbackDiscardGuard } from "./use-feedback-discard-guard"

const MAX_CONTEXT_LENGTH = 2_048

export function normalizeFeedbackParam(
  value: string | string[] | undefined,
): string | undefined {
  const first = Array.isArray(value) ? value[0] : value
  const normalized = first?.trim().slice(0, MAX_CONTEXT_LENGTH)
  return normalized ? normalized : undefined
}

// A compose sheet (Mail, the M3 full-screen dialog): Cancel / title / Send in
// the native header, the two fields in an inset-grouped form that scrolls
// alone above the keyboard. A sent message closes the sheet with a success
// haptic; a failed one (offline, 5xx) keeps the draft and shows why on top.
export default function FeedbackScreen() {
  const { t } = useTranslation()
  const params = useLocalSearchParams<{
    calendarUrl?: string | string[]
    schoolId?: string | string[]
    schoolName?: string | string[]
    calendarName?: string | string[]
  }>()
  const calendarUrl = normalizeFeedbackParam(params.calendarUrl)
  const schoolId = normalizeFeedbackParam(params.schoolId)
  const schoolName = normalizeFeedbackParam(params.schoolName)
  const calendarName = normalizeFeedbackParam(params.calendarName)
  const context = {
    ...(calendarUrl ? { calendarUrl } : {}),
    ...(schoolId ? { schoolId } : {}),
    ...(schoolName ? { schoolName } : {}),
    ...(calendarName ? { calendarName } : {}),
  }
  const {
    sendFeedback,
    isPending,
    failed: submitFailed,
    reset,
  } = useSendFeedback()
  const messageRef = useRef<TextFieldRef>(null)
  const submitInFlightRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const [initialEmail] = useState(getRememberedEmail)
  const [email, setEmail] = useState(initialEmail)
  const [message, setMessage] = useState("")
  const [errors, setErrors] = useState<FeedbackFormErrors>({})

  const dirty = message.trim().length > 0 || email.trim() !== initialEmail
  const guard = useFeedbackDiscardGuard({ dirty, busy: isPending })
  const ready = email.trim().length > 0 && message.trim().length > 0

  const submit = async () => {
    if (isPending || submitInFlightRef.current) return
    const validation = validateFeedbackForm({ email, message })
    if (!validation.valid) {
      setErrors(validation.errors)
      haptics.error()
      return
    }

    setErrors({})
    reset()
    setRememberedEmail(validation.values.email)
    submitInFlightRef.current = true

    // try/catch, not try/finally: React Compiler cannot lower a try without a
    // catch. `run` already records and reports failures, so a throw here is
    // only ever "not sent".
    let sent = false
    try {
      sent = await sendFeedback({ ...validation.values, ...context })
    } catch {
      sent = false
    }
    submitInFlightRef.current = false

    // A send that settles after the user left must not pop a route on
    // whatever screen is showing now.
    if (!mountedRef.current) return
    if (!sent) {
      haptics.error()
      return
    }
    haptics.success()
    AccessibilityInfo.announceForAccessibility(t("feedback.success.message"))
    guard.allowLeave()
    router.back()
  }

  return (
    <>
      <Stack.Screen options={{ title: t("feedback.title") }} />
      <SheetHeader
        testID="feedback"
        cancel={{
          label: t("feedback.cancel"),
          onPress: guard.requestClose,
          disabled: isPending,
        }}
        save={{
          label: t("feedback.submit"),
          onPress: () => void submit(),
          disabled: !ready || isPending,
        }}
        loading={isPending}
        dismissDisabled={dirty || isPending}
      />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        lane="readable"
        testID="feedback-layout-owner"
      >
        {() => (
          <KeyboardSafeActionLayout
            testID="feedback-keyboard-layout"
            contentTestID="feedback-scroll-owner"
            contentContainerStyle={styles.form}
          >
            {submitFailed ? (
              <ErrorNotice
                testID="feedback-submit-error"
                message={t("feedback.failure")}
                compact
                style={styles.notice}
              />
            ) : null}

            <ListSection testID="feedback-section-email">
              <ListCell testID="feedback-email-cell">
                <TextField
                  testID="feedback-email-input"
                  variant="grouped"
                  label=""
                  accessibilityLabel={t("feedback.email.label")}
                  placeholder={t("feedback.email.label")}
                  error={errors.email && t(errors.email)}
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value)
                    if (errors.email)
                      setErrors(({ email: _email, ...current }) => current)
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  keyboardType="email-address"
                  inputMode="email"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => messageRef.current?.focus()}
                  disabled={isPending}
                />
              </ListCell>
            </ListSection>

            <ListSection
              testID="feedback-section-message"
              footer={t("feedback.intro")}
            >
              <ListCell testID="feedback-message-cell">
                <TextField
                  ref={messageRef}
                  testID="feedback-message-input"
                  variant="grouped"
                  label=""
                  accessibilityLabel={t("feedback.message.label")}
                  placeholder={t("feedback.message.label")}
                  error={errors.message && t(errors.message)}
                  value={message}
                  onChangeText={(value) => {
                    setMessage(value)
                    if (errors.message)
                      setErrors(({ message: _message, ...current }) => current)
                  }}
                  autoCapitalize="sentences"
                  multiline
                  disabled={isPending}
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
