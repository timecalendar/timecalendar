import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { displayEventTitle } from "@/features/calendar/data"
import { joinParts, useTasksHub } from "@/features/tasks-hub/data"

import { useCountdownText } from "./countdown-text"

// A one-row grouped card linking to the Tasks hub — open and overdue counts,
// and the next exam's countdown. Self-contained (it reads the hub itself), so
// Home or any other screen can drop it in without new wiring.

export interface TasksHubSummaryCardProps {
  /** Optional section title above the card. */
  title?: string | undefined
  testID?: string | undefined
}

export function TasksHubSummaryCard({
  title,
  testID = "tasks-hub-summary",
}: TasksHubSummaryCardProps) {
  const { t } = useTranslation()
  const { summary, ready } = useTasksHub()
  const countdownText = useCountdownText()

  const counts =
    summary.open === 0
      ? t("tasksHub.summary.none")
      : joinParts([
          t("tasksHub.summary.open", { count: summary.open }),
          summary.overdue > 0
            ? t("tasksHub.summary.overdue", { count: summary.overdue })
            : undefined,
        ])
  const nextExam = summary.nextExam
  const examLine =
    nextExam === undefined
      ? undefined
      : t("tasksHub.summary.nextExam", {
          countdown: countdownText(nextExam.countdown).short,
          title: displayEventTitle(
            nextExam.event.title,
            t("calendar.event.noTitle"),
          ),
        })

  return (
    <ListSection title={title} testID={testID}>
      <ListRow
        testID={`${testID}-row`}
        label={t("tasksHub.summary.title")}
        subtitle={ready ? counts : undefined}
        details={examLine === undefined ? undefined : [examLine]}
        overline={
          summary.overdue > 0
            ? {
                text: t("tasksHub.bucket.overdue"),
                tone: "destructive",
              }
            : undefined
        }
        leading={{ icon: { ios: "checklist", android: "check_circle" } }}
        trailing="chevron"
        href="/tasks"
        hint={t("tasksHub.summary.hint")}
      />
    </ListSection>
  )
}
