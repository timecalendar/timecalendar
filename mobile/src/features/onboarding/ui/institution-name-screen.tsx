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
import {
  isImportNameWithinLimit,
  normalizeImportName,
  useImportDraft,
} from "@/features/onboarding/draft"
import { clearSelection } from "@/features/school-selection"

// The name is required (unlike the programme name, which Skip may leave empty):
// it is the only institution signal an unlisted import carries, so an empty one
// produces a calendar support cannot place.
//
// Submitting clears the persisted school selection: the group step still writes
// it, and a stale school id there would attribute this unlisted import to a
// school the student said they could not find.
//
// An inset-grouped form, top-aligned like a native Settings form: the field
// owns focus on arrival, Return submits (iOS greys it while the field is
// empty) and Continue stays pinned above the keyboard.
export default function InstitutionNameScreen() {
  const { t } = useTranslation()
  const { setUnlistedInstitution } = useImportDraft()
  const [name, setName] = useState("")
  const [errorKey, setErrorKey] = useState<string | null>(null)

  const submit = () => {
    const normalized = normalizeImportName(name)
    if (normalized === "") {
      setErrorKey("onboarding.institution.error.required")
      return
    }
    if (!isImportNameWithinLimit(normalized)) {
      setErrorKey("onboarding.institution.error.tooLong")
      return
    }
    setErrorKey(null)
    setUnlistedInstitution(normalized)
    clearSelection()
    router.push("/onboarding/programme")
  }

  return (
    <>
      <Stack.Screen options={{ title: t("onboarding.institution.title") }} />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        testID="onboarding-institution-content"
        lane="readable"
      >
        {() => (
          <KeyboardSafeActionLayout
            testID="onboarding-institution-keyboard-layout"
            contentContainerStyle={styles.form}
            actions={
              <Button
                variant="filled"
                size="large"
                testID="onboarding-institution-continue"
                label={t("onboarding.institution.continue")}
                accessibilityLabel={t("onboarding.institution.continueLabel")}
                onPress={submit}
              />
            }
          >
            <ListSection
              testID="onboarding-institution-section"
              title={t("onboarding.institution.fieldLabel")}
              footer={t("onboarding.institution.helper")}
            >
              <ListCell testID="onboarding-institution-cell">
                <TextField
                  testID="onboarding-institution-input"
                  variant="grouped"
                  label=""
                  accessibilityLabel={t("onboarding.institution.fieldLabel")}
                  error={errorKey && t(errorKey)}
                  placeholder={t("onboarding.institution.placeholder")}
                  value={name}
                  onChangeText={(next) => {
                    setName(next)
                    if (errorKey !== null) setErrorKey(null)
                  }}
                  autoFocus
                  autoCapitalize="words"
                  autoCorrect={false}
                  autoComplete="off"
                  returnKeyType="next"
                  enablesReturnKeyAutomatically
                  submitBehavior="submit"
                  onSubmitEditing={submit}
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
