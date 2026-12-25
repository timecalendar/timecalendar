import { router } from "expo-router"
import * as WebBrowser from "expo-web-browser"

import type { CalendarImportFields } from "@/features/calendar-sources/data"
import { recordUnknownError } from "@/firebase"

const STATUS_PAGE_URL = "https://status.timecalendar.app/"

/** Opens the support form with what is known of an import that failed. */
export function reportImport(url: string, fields: CalendarImportFields) {
  router.push({
    pathname: "/feedback",
    params: {
      ...(url ? { calendarUrl: url } : {}),
      ...(fields.schoolId ? { schoolId: fields.schoolId } : {}),
      ...(fields.schoolName ? { schoolName: fields.schoolName } : {}),
      ...(fields.name ? { calendarName: fields.name } : {}),
    },
  })
}

export async function openStatusPage() {
  try {
    await WebBrowser.openBrowserAsync(STATUS_PAGE_URL)
  } catch (error) {
    recordUnknownError(error, "calendar-sources/open-status")
  }
}
