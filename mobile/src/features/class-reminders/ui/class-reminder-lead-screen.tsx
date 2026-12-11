import { router, Stack } from "expo-router"
import { useTranslation } from "react-i18next"

import {
  NativeList,
  NativeListChoiceRow,
  NativeListSection,
} from "@/components/chrome"
import { haptics } from "@/design"
import {
  CLASS_REMINDER_LEAD_MINUTES,
  formatReminderDuration,
  updateClassReminderPrefs,
  useClassReminderPrefs,
} from "@/features/class-reminders/data"

// The iOS chooser for the first-class lead time (a pushed page of checkmark
// rows, like the notification frequency); Android picks in a radio dialog on
// the settings screen instead.
export function ClassReminderLeadScreen() {
  const { t } = useTranslation()
  const prefs = useClassReminderPrefs()
  return (
    <>
      <Stack.Screen options={{ title: t("classReminders.lead.title") }} />
      <NativeList>
        <NativeListSection>
          {CLASS_REMINDER_LEAD_MINUTES.map((minutes) => (
            <NativeListChoiceRow
              key={minutes}
              label={t("classReminders.lead.value", {
                duration: formatReminderDuration(minutes, t),
              })}
              selected={prefs.firstClassLeadMinutes === minutes}
              selectedAccessibilityLabel={t("classReminders.selected")}
              testID={`class-reminders-lead-choice-${minutes}`}
              onSelect={() => {
                if (minutes !== prefs.firstClassLeadMinutes) haptics.selection()
                updateClassReminderPrefs({ firstClassLeadMinutes: minutes })
                router.back()
              }}
            />
          ))}
        </NativeListSection>
      </NativeList>
    </>
  )
}
