import { useTranslation } from "react-i18next"

import { NativeTabs } from "@/components/chrome"
import { useIsCalendarBehind } from "@/features/calendar/data"

export default function AppTabs() {
  const { t } = useTranslation()
  // A press then comes to `CalendarTab`, which opens the tab with its new week.
  const isCalendarBehind = useIsCalendarBehind()

  return (
    <NativeTabs>
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>
          {t("home.tab.label")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger
        name="calendar"
        disableScrollToTop
        disabled={isCalendarBehind}
      >
        <NativeTabs.Trigger.Label>
          {t("calendar.tab.label")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>
          {t("settingsHub.tab.label")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
