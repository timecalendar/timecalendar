import { router, Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import {
  Button,
  KeyboardSafeActionLayout,
  ListCell,
  ListSection,
  RootPage,
  TextField,
} from "@/design"
import { emitExportGuideEvent } from "@/features/export-guides/ui"
import {
  decideIntranetUrl,
  isImportNameWithinLimit,
  normalizeImportName,
  useImportDraft,
  useJourneyGateRoute,
} from "@/features/onboarding/draft"

// "Nom de formation" is the programme of study, not a grade: it is what
// students actually type and what support recognises a cohort by.
//
// Both ways forward live in one place, the footer pinned above the keyboard:
// the filled Continue, and under it a quiet text Skip (the "Set Up Later"
// posture of a native setup flow). Skipping stays a deliberate secondary act,
// so an empty name is never the path of least resistance. Continue is disabled
// while the field is empty, which makes Skip the only route to an empty name;
// the app never invents one.
//
// Return is never dead: iOS greys it while the field is empty
// (enablesReturnKeyAutomatically); where the OS cannot, an empty Return means
// "Next without a name" and takes the Skip path.
export default function ProgrammeScreen() {
  const { t } = useTranslation()
  const { state, draft, setCalendarName } = useImportDraft()
  const legal = useJourneyGateRoute(state, "programme")
  const [name, setName] = useState("")
  const [errorKey, setErrorKey] = useState<string | null>(null)

  const normalized = normalizeImportName(name)
  const canContinue = normalized !== ""

  const advance = (value: string) => {
    setCalendarName(value)
    if (draft?.institution.kind === "unlisted") {
      router.push("/onboarding/export-guide/providers")
      return
    }
    if (draft?.institution.kind !== "listed") {
      router.replace("/onboarding/school")
      return
    }
    const { exportGuide } = draft.institution.school
    if (exportGuide.requireConnect) {
      const intranet = decideIntranetUrl(draft.institution.school.intranetUrl)
      if (intranet.kind === "safe") {
        router.push("/onboarding/connect")
        return
      }
      emitExportGuideEvent({
        name: "export_guide_connect_skipped",
        params: {
          reason: intranet.kind === "missing" ? "missing_url" : "unsafe_url",
          provider_slug: exportGuide.providerSlug,
        },
      })
    }
    router.push("/onboarding/export-guide/0")
  }

  const submit = () => {
    if (!canContinue) return
    if (!isImportNameWithinLimit(normalized)) {
      setErrorKey("onboarding.programme.error.tooLong")
      return
    }
    setErrorKey(null)
    advance(normalized)
  }

  const skip = () => advance("")

  if (!legal) return null

  return (
    <>
      <Stack.Screen options={{ title: t("onboarding.programme.title") }} />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        testID="onboarding-programme-content"
        lane="readable"
      >
        {() => (
          <KeyboardSafeActionLayout
            testID="onboarding-programme-keyboard-layout"
            contentContainerStyle={styles.form}
            actions={
              <>
                <Button
                  variant="filled"
                  size="large"
                  testID="onboarding-programme-continue"
                  label={t("onboarding.programme.continue")}
                  accessibilityLabel={t("onboarding.programme.continueLabel")}
                  disabled={!canContinue}
                  onPress={submit}
                />
                <Button
                  variant="text"
                  testID="onboarding-programme-skip"
                  label={t("onboarding.programme.skip")}
                  accessibilityLabel={t("onboarding.programme.skipLabel")}
                  onPress={skip}
                />
              </>
            }
          >
            <ListSection
              testID="onboarding-programme-section"
              title={t("onboarding.programme.fieldLabel")}
              footer={t("onboarding.programme.helper")}
            >
              <ListCell testID="onboarding-programme-cell">
                <TextField
                  testID="onboarding-programme-input"
                  variant="grouped"
                  label=""
                  accessibilityLabel={t("onboarding.programme.fieldLabel")}
                  error={errorKey && t(errorKey)}
                  placeholder={t("onboarding.programme.placeholder")}
                  value={name}
                  onChangeText={(next) => {
                    setName(next)
                    if (errorKey !== null) setErrorKey(null)
                  }}
                  autoFocus
                  autoCapitalize="sentences"
                  autoCorrect={false}
                  autoComplete="off"
                  returnKeyType="next"
                  enablesReturnKeyAutomatically
                  submitBehavior="submit"
                  onSubmitEditing={canContinue ? submit : skip}
                />
              </ListCell>
            </ListSection>
          </KeyboardSafeActionLayout>
        )}
      </RootPage>
    </>
  )
}

// The section spaces itself (ListSection's bottom margin), as in a SwiftUI
// Form; the layout's field gap would double it.
const styles = StyleSheet.create({
  form: { gap: 0 },
})
