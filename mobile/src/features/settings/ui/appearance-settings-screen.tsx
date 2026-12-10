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

  return (
    <>
      <Stack.Screen options={{ title: t("settings.title") }} />
      <NativeList>
        <NativeListSection title={t("settings.theme.label")}>
          {Platform.OS === "ios" ? (
            themeOptions.map((option) => (
              <NativeListChoiceRow
                key={option.value}
                label={option.label}
                selected={theme.preference === option.value}
                selectedAccessibilityLabel={t("settings.selected")}
                testID={`settings-theme-choice-${option.value}`}
                onSelect={() => theme.setPreference(option.value)}
              />
            ))
          ) : (
            <NativeListRow
              kind="action"
              label={t("settings.theme.label")}
              value={
                themeOptions.find((o) => o.value === theme.preference)?.label
              }
              testID="settings-theme-row"
              onPress={() => setThemeDialog(true)}
            />
          )}
        </NativeListSection>
        <NativeListSection title={t("settings.startupTab.label")}>
          {Platform.OS === "ios" ? (
            startupTabOptions.map((option) => (
              <NativeListChoiceRow
                key={option.value}
                label={option.label}
                selected={startupTab === option.value}
                selectedAccessibilityLabel={t("settings.selected")}
                testID={`settings-startup-tab-choice-${option.value}`}
                onSelect={() => setStartupTab(option.value)}
              />
            ))
          ) : (
            <NativeListRow
              kind="action"
              label={t("settings.startupTab.label")}
              value={
                startupTabOptions.find((o) => o.value === startupTab)?.label
              }
              testID="settings-startup-tab-row"
              onPress={() => setStartupTabDialog(true)}
            />
          )}
        </NativeListSection>
        <NativeListSection title={t("settings.language.label")}>
          <NativeListRow
            kind={Platform.OS === "ios" ? "navigation" : "action"}
            label={t("settings.language.label")}
            value={
              languageOptions.find((o) => o.value === language.preference)
                ?.label
            }
            href={Platform.OS === "ios" ? "/language-settings" : undefined}
            testID="settings-language-row"
            onPress={
              Platform.OS === "android"
                ? () => setLanguageDialog(true)
                : undefined
            }
          />
        </NativeListSection>
      </NativeList>
      <NativeListRadioDialog
        visible={themeDialog}
        title={t("settings.theme.label")}
        cancelLabel={t("settings.cancel")}
        value={theme.preference}
        options={themeOptions}
        testID="settings-theme-dialog"
        onDismiss={() => setThemeDialog(false)}
        onSelect={(value) => {
          theme.setPreference(value)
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
          language.setPreference(value)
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
          setStartupTab(value)
          setStartupTabDialog(false)
        }}
      />
    </>
  )
}
