import { BLIND_SPOT_CASES } from "./blindSpotCases"
import { CASES } from "./cases"
import { CUT_CREATIONS } from "./cutCreationCases"
import { JOINING_CASES } from "./joiningCases"
import { LATE_PAGES, PARTS_OF_CREATIONS } from "./latePageCases"
import { JOINING_RULE_CASES } from "./joiningRuleCases"
import { LINE_CASES } from "./lineCases"
import { LOST_ANSWERS } from "./lostAnswerCases"
import { MERGED_CALENDARS } from "./mergedCalendarCases"
import { NOT_KEPT_CASES } from "./notKeptCases"
import { OFFER_CASES } from "./offerCases"
import { PAGE_CUT_CASES } from "./pageCutCases"
import { REFUSED_CALENDARS } from "./refusedCalendarCases"
import { REMOVED_CALENDARS } from "./removedCalendarCases"
import { RESTORED_CALENDARS } from "./restoredCalendarCases"
import { RESTORED_VALUES } from "./restoredValueCases"

/** Every script written by hand. */
export const ALL_CASES = [
  ...BLIND_SPOT_CASES,
  ...CASES,
  ...JOINING_CASES,
  ...JOINING_RULE_CASES,
  ...LINE_CASES,
  ...NOT_KEPT_CASES,
  ...OFFER_CASES,
  ...PAGE_CUT_CASES,
  ...REFUSED_CALENDARS,
  ...MERGED_CALENDARS,
  ...REMOVED_CALENDARS,
  ...RESTORED_CALENDARS,
  ...RESTORED_VALUES,
  ...LATE_PAGES,
  ...PARTS_OF_CREATIONS,
  ...CUT_CREATIONS,
  ...LOST_ANSWERS,
]
