import { router, Stack } from "expo-router"
import { useTranslation } from "react-i18next"

import {
  NativeList,
  NativeListChoiceRow,
  NativeListSection,
} from "@/components/chrome"
import { haptics } from "@/design"
import {
  type LanguagePreference,
  useLanguagePreference,
} from "@/features/settings/prefs"

export function LanguageSettingsScreen() {
  const { t } = useTranslation()
  const language = useLanguagePreference()
  const options: readonly { label: string; value: LanguagePreference }[] = [
    { label: t("settings.language.system"), value: "system" },
    { label: t("settings.language.fr"), value: "fr" },
    { label: t("settings.language.en"), value: "en" },
  ]
  return (
    <>
      <Stack.Screen options={{ title: t("settings.language.label") }} />
      <NativeList>
        <NativeListSection>
          {options.map((option) => (
            <NativeListChoiceRow
              key={option.value}
              label={option.label}
              selected={language.preference === option.value}
              selectedAccessibilityLabel={t("settings.selected")}
              testID={`settings-language-choice-${option.value}`}
              onSelect={() => {
                // Re-picking the current language keeps the page; a real
                // change ticks and returns to Appearance, as iOS pickers do.
                const changed = option.value !== language.preference
                language.setPreference(option.value)
                if (!changed) return
                haptics.selection()
                if (router.canGoBack()) router.back()
              }}
            />
          ))}
        </NativeListSection>
      </NativeList>
    </>
  )
}
