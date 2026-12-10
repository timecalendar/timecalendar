import { Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform } from "react-native"

import {
  NativeList,
  NativeListChoiceRow,
  NativeListRadioDialog,
  NativeListRow,
  NativeListSection,
} from "@/components/chrome"
import { haptics } from "@/design"
import {
  type LanguagePreference,
  type StartupTab,
  type ThemePreference,
  useLanguagePreference,
  useStartupTabPreference,
  useThemePreference,
} from "@/features/settings/prefs"

export default function AppearanceSettingsScreen() {
  const { t } = useTranslation()
  const theme = useThemePreference()
  const language = useLanguagePreference()
  const [themeDialog, setThemeDialog] = useState(false)
  const [languageDialog, setLanguageDialog] = useState(false)
  const { startupTab, setStartupTab } = useStartupTabPreference()
  const [startupTabDialog, setStartupTabDialog] = useState(false)
  const themeOptions: readonly { label: string; value: ThemePreference }[] = [
    { label: t("settings.theme.system"), value: "system" },
    { label: t("settings.theme.light"), value: "light" },
    { label: t("settings.theme.dark"), value: "dark" },
  ]
  const languageOptions: readonly {
    label: string
    value: LanguagePreference
  }[] = [
    { label: t("settings.language.system"), value: "system" },
    { label: t("settings.language.fr"), value: "fr" },
    { label: t("settings.language.en"), value: "en" },
  ]
  const startupTabOptions: readonly { label: string; value: StartupTab }[] = [
    { label: t("settings.startupTab.home"), value: "home" },
    { label: t("settings.startupTab.calendar"), value: "calendar" },
  ]
  const chooseTheme = (value: ThemePreference) => {
    if (value !== theme.preference) haptics.selection()
    theme.setPreference(value)
  }
  const chooseStartupTab = (value: StartupTab) => {
    if (value !== startupTab) haptics.selection()
    setStartupTab(value)
  }
  const chooseLanguage = (value: LanguagePreference) => {
    if (value !== language.preference) haptics.selection()
    language.setPreference(value)
  }
  const languageValue = languageOptions.find(
    (o) => o.value === language.preference,
  )?.label

  return (
    <>
      <Stack.Screen options={{ title: t("settings.title") }} />
      {Platform.OS === "ios" ? (
        // iOS: inline checkmark choices under a section title, then the
        // language row on its own — the row names itself, so its section
        // carries no second "Language" title.
        <NativeList>
          <NativeListSection title={t("settings.theme.label")}>
            {themeOptions.map((option) => (
              <NativeListChoiceRow
                key={option.value}
                label={option.label}
                selected={theme.preference === option.value}
                selectedAccessibilityLabel={t("settings.selected")}
                testID={`settings-theme-choice-${option.value}`}
                onSelect={() => chooseTheme(option.value)}
              />
            ))}
          </NativeListSection>
          <NativeListSection title={t("settings.startupTab.label")}>
            {startupTabOptions.map((option) => (
              <NativeListChoiceRow
                key={option.value}
                label={option.label}
                selected={startupTab === option.value}
                selectedAccessibilityLabel={t("settings.selected")}
                testID={`settings-startup-tab-choice-${option.value}`}
                onSelect={() => chooseStartupTab(option.value)}
              />
            ))}
          </NativeListSection>
          <NativeListSection>
            <NativeListRow
              kind="navigation"
              label={t("settings.language.label")}
              value={languageValue}
              href="/language-settings"
              testID="settings-language-row"
            />
          </NativeListSection>
        </NativeList>
      ) : (
        // Android: one M3 group of value rows, each opening its radio
        // dialog. The row label is the only name, never a section title too.
        <NativeList>
          <NativeListSection>
            <NativeListRow
              kind="action"
              label={t("settings.theme.label")}
              value={
                themeOptions.find((o) => o.value === theme.preference)?.label
              }
              testID="settings-theme-row"
              onPress={() => setThemeDialog(true)}
            />
            <NativeListRow
              kind="action"
              label={t("settings.startupTab.label")}
              value={
                startupTabOptions.find((o) => o.value === startupTab)?.label
              }
              testID="settings-startup-tab-row"
              onPress={() => setStartupTabDialog(true)}
            />
            <NativeListRow
              kind="action"
              label={t("settings.language.label")}
              value={languageValue}
              testID="settings-language-row"
              onPress={() => setLanguageDialog(true)}
            />
          </NativeListSection>
        </NativeList>
      )}
      <NativeListRadioDialog
        visible={themeDialog}
        title={t("settings.theme.label")}
        cancelLabel={t("settings.cancel")}
        value={theme.preference}
        options={themeOptions}
        testID="settings-theme-dialog"
        onDismiss={() => setThemeDialog(false)}
        onSelect={(value) => {
          chooseTheme(value)
          setThemeDialog(false)
        }}
      />
      <NativeListRadioDialog
        visible={languageDialog}
        title={t("settings.language.label")}
        cancelLabel={t("settings.cancel")}
        value={language.preference}
        options={languageOptions}
        testID="settings-language-dialog"
        onDismiss={() => setLanguageDialog(false)}
        onSelect={(value) => {
          chooseLanguage(value)
          setLanguageDialog(false)
        }}
      />
      <NativeListRadioDialog
        visible={startupTabDialog}
        title={t("settings.startupTab.label")}
        cancelLabel={t("settings.cancel")}
        value={startupTab}
        options={startupTabOptions}
        testID="settings-startup-tab-dialog"
        onDismiss={() => setStartupTabDialog(false)}
        onSelect={(value) => {
          chooseStartupTab(value)
          setStartupTabDialog(false)
        }}
      />
    </>
  )
}
