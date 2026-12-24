import type { JoiningSheet } from "@timecalendar/client-core/sync"

/** Nothing to add: this browser is empty, and so is the account. */
export const isEmptySheet = ({ account, onDevice }: JoiningSheet) =>
  account !== "full" &&
  onDevice.calendars.length === 0 &&
  onDevice.personalEvents +
    onDevice.tasks +
    onDevice.subjects +
    onDevice.classMarks ===
    0

/** The key of its title. */
export const joiningTitle = (sheet: JoiningSheet) => {
  if (isEmptySheet(sheet)) return "joining.titleEmpty"
  return sheet.isFromOtherAccount ? "joining.titleOther" : "joining.title"
}
