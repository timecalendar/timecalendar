import type { Contents, JoiningSheet } from "@timecalendar/client-core/sync"

export const holdsNothing = (contents: Contents) =>
  contents.calendars.length === 0 &&
  contents.personalEvents +
    contents.tasks +
    contents.subjects +
    contents.classMarks ===
    0

/** Nothing to add nor to lose: this browser is empty, and so is the account. */
export const isEmptySheet = ({ account, onDevice, notKept }: JoiningSheet) =>
  account !== "full" && notKept.length === 0 && holdsNothing(onDevice)

/** The question is only about values that no copy will hold. */
export const hasOnlyValues = ({ added, notKept }: JoiningSheet) =>
  notKept.length > 0 && holdsNothing(added)

/** The key of its title. */
export const joiningTitle = (sheet: JoiningSheet) => {
  if (isEmptySheet(sheet)) return "joining.titleEmpty"
  if (sheet.isFromOtherAccount) return "joining.titleOther"
  return hasOnlyValues(sheet) ? "joining.titleValues" : "joining.title"
}
