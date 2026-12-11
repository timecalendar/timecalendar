import { useTranslation } from "react-i18next"

import { type Countdown, countdownLabel } from "@/features/tasks-hub/data"

// An exam countdown as shown ("D-3" / "J-3", "Today", "Tomorrow") and as
// spoken ("In 3 days" / "Dans 3 jours"): assistive tech never reads "D-3".
export function useCountdownText() {
  const { t } = useTranslation()
  return (countdown: Countdown) => {
    const label = countdownLabel(countdown)
    const short =
      label.key === "tasksHub.countdown.days"
        ? t(label.key, { count: label.count })
        : t(label.key)
    const spoken =
      countdown.kind === "days"
        ? t("tasksHub.countdown.daysLabel", { count: countdown.days })
        : short
    return { short, spoken }
  }
}
