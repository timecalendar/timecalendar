import type { Decorator } from "@storybook/react-vite"
import { I18nextProvider } from "react-i18next"
import { Toaster } from "@timecalendar/design/components"
import { i18n } from "@/lib/i18n"
import { workspaceActions } from "../store/calendarStore"
import { makeEventData, makeSynced, openTestWorkspace } from "./workspace"

// A workspace in memory, for the stories whose buttons save an edit.

const english = i18n.cloneInstance({ lng: "en" })

/** The story in English; the app's dates are in French in both languages. */
export const inEnglish: Decorator = (Story) => (
  <I18nextProvider i18n={english}>
    <Story />
  </I18nextProvider>
)

export const withToasts: Decorator = (Story) => (
  <>
    <Story />
    <Toaster />
  </>
)

const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).toISOString()

export const WEB = [14, 15, 16].map((day, index) =>
  makeEventData({
    uid: `web-${index}`,
    title: "Développement web",
    color: "#F59E0B",
    start: at(day, 13),
    end: at(day, 15),
  }),
)
export const DATABASES = makeEventData({
  uid: "bdd",
  title: "Bases de données relationnelles",
  color: "#10B981",
  start: at(17, 8),
  end: at(17, 10),
})
export const NETWORKS = makeEventData({
  uid: "net",
  title: "Réseaux",
  start: at(18, 8),
  end: at(18, 10),
})

/** What the school sends, now or later. */
export const refreshStory = (
  events = [...WEB, DATABASES, NETWORKS],
  syncedAt = "2026-12-14T06:00:00.000Z",
) =>
  workspaceActions.applySyncResults(
    [makeSynced("story", "L3 Informatique", events)],
    syncedAt,
  )

/** Opens an empty workspace with one calendar and its classes. */
export async function openStoryWorkspace() {
  await openTestWorkspace()
  await workspaceActions.addCalendar({
    token: "story",
    name: "L3 Informatique",
  })
  await refreshStory()
}
