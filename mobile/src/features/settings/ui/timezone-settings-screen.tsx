import { router, Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  NativeList,
  NativeListRow,
  NativeListSection,
  NativeListSwitchRow,
} from "@/components/chrome"
import { haptics } from "@/design"
import {
  formatTimezoneOffset,
  getTimezoneCityLabel,
  getTimezoneRecord,
  type TimezoneCatalogLocale,
} from "@/features/settings/data/timezone-catalog"
import {
  restoreManualTimezone,
  setAutomaticTimezone,
  useDisplayZone,
  useTimezonePreferenceRead,
} from "@/features/settings/prefs"

// "Paris (UTC+01:00)" instead of the raw IANA identifier. An identifier the
// catalog or the runtime does not know (a corrupt or unsupported stored value)
// stays raw, so the user can still see exactly what was stored.
function zoneLabel(
  identifier: string,
  locale: TimezoneCatalogLocale,
  now: Date,
): string {
  const record = getTimezoneRecord(identifier)
  const offset = formatTimezoneOffset(identifier, now)
  if (!record || offset === undefined) return identifier
  return `${getTimezoneCityLabel(record, locale)} (${offset})`
}

export default function TimezoneSettingsScreen() {
  const { t, i18n } = useTranslation()
  const locale: TimezoneCatalogLocale =
    i18n.resolvedLanguage === "fr" ? "fr" : "en"
  // One instant per visit: the offset is read once, as in the chooser.
  const [now] = useState(() => new Date())
  const preference = useTimezonePreferenceRead()
  const displayZone = useDisplayZone()
  const automatic = preference.kind === "system"
  const manualIdentifier =
    preference.kind === "available" || preference.kind === "unavailable"
      ? preference.identifier
      : preference.kind === "invalid"
        ? (preference.raw ?? displayZone)
        : displayZone
  const usesFallback =
    preference.kind === "unavailable" || preference.kind === "invalid"

  return (
    <>
      <Stack.Screen options={{ title: t("settings.timezone.title") }} />
      <NativeList>
        <NativeListSection testID="settings-timezone-section">
          <NativeListSwitchRow
            label={t("settings.timezone.useDevice")}
            value={automatic}
            testID="settings-timezone-device-row"
            switchTestID="settings-timezone-device-switch"
            onValueChange={(next) => {
              haptics.selection()
              if (next) setAutomaticTimezone()
              else restoreManualTimezone()
            }}
          />
          {automatic ? (
            <NativeListRow
              kind="value"
              label={t("settings.timezone.effective")}
              value={zoneLabel(displayZone, locale, now)}
              testID="settings-timezone-effective-row"
            />
          ) : (
            <>
              {/* The chooser is a form sheet, not a push: an action row with
                  the value trailing, no disclosure chevron. */}
              <NativeListRow
                kind="action"
                label={t("settings.timezone.manual")}
                value={zoneLabel(manualIdentifier, locale, now)}
                badge={
                  usesFallback ? t("settings.timezone.unavailable") : undefined
                }
                hint={t("settings.timezone.openChooserHint")}
                onPress={() => router.push("/timezone-chooser")}
                testID="settings-timezone-manual-row"
              />
              {usesFallback ? (
                <NativeListRow
                  kind="value"
                  label={t("settings.timezone.fallback")}
                  value={zoneLabel(displayZone, locale, now)}
                  testID="settings-timezone-fallback-row"
                />
              ) : null}
            </>
          )}
        </NativeListSection>
      </NativeList>
    </>
  )
}
