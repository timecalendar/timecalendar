/** What a visitor can do with a shared timetable. */
export type PublicTimetableActions = {
  onOpenInWebApp: () => void
  onSearch: () => void
  onShowShortcuts: () => void
  onPrint: () => void
  onCopyLink: () => void
}
