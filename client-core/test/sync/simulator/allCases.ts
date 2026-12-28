import { ACCEPTED_LOSS_CASES } from "./acceptedLossCases"
import { ASKED_AGAIN } from "./askedAgainCases"
import { BETWEEN_PAGES } from "./betweenPagesCases"
import { BLIND_SPOT_CASES } from "./blindSpotCases"
import { BOTH_TEXTS } from "./bothTextsCases"
import { CASES } from "./cases"
import { COPIED_PHONE_CASES } from "./copiedPhoneCases"
import { CUT_CREATIONS } from "./cutCreationCases"
import { CLOSED_LINE_CASES } from "./closedLineCases"
import { RESTORED_LINE_CASES } from "./restoredLineCases"
import { DELETED_TEXT_CASES } from "./deletedTextCases"
import { EXCUSE_CASES } from "./excuseCases"
import { GONE_DATES } from "./goneDateCases"
import { WITH_EVENT } from "./withEventCases"
import { SHOWN_TASKS } from "./shownTaskCases"
import { GONE_WITH_EVENT } from "./goneWithEventCases"
import { JOINING_CASES } from "./joiningCases"
import { LATE_PAGES, PARTS_OF_CREATIONS } from "./latePageCases"
import { JOINING_RULE_CASES } from "./joiningRuleCases"
import { LINE_CASES } from "./lineCases"
import { LOST_ANSWERS } from "./lostAnswerCases"
import { LINE_END_CASES } from "./lineEndCases"
import { MERGED_CALENDARS } from "./mergedCalendarCases"
import { MOVED_AWAY } from "./movedAwayCases"
import { MOVED_TASKS } from "./movedTaskCases"
import { MOVED_BETWEEN_PAGES, MOVED_TO_DELETED } from "./movedToDeletedCases"
import { NEVER_SET_CASES } from "./neverSetCases"
import { NOT_KEPT_CASES } from "./notKeptCases"
import { OFFER_CASES } from "./offerCases"
import { PAGE_CUT_CASES } from "./pageCutCases"
import {
  REFUSED_CALENDARS,
  REFUSED_THEN_RESTORED,
  WITHOUT_LINK,
} from "./refusedCalendarCases"
import { REMOVED_CALENDARS } from "./removedCalendarCases"
import { RESTORED_CALENDARS } from "./restoredCalendarCases"
import { RESTORED_SEED_CASES } from "./restoredSeedCases"
import { RESTORED_VALUES } from "./restoredValueCases"
import { SEED_CASES } from "./seedCases"
import { LATER_SEED_CASES } from "./laterSeedCases"
import { LATE_SEED_CASES } from "./lateSeedCases"
import { SERIES_CASES } from "./seriesCases"
import { SERIES_CUT_CASES } from "./seriesCutCases"
import { SERIES_EDIT_CASES } from "./seriesEditCases"
import { SERIES_ACCEPTED_CASES } from "./seriesAcceptedCases"
import { SERIES_HIDDEN_CASES } from "./seriesHiddenCases"
import { SERIES_RARE_CASES } from "./seriesRareCases"
import { SERIES_SEED_CASES } from "./seriesSeedCases"
import { FREED_DAY_CASES } from "./freedDayCases"
import { SERIES_PLAN_CASES } from "./seriesPlanCases"
import { SERIES_FAMILY_CASES } from "./seriesFamilyCases"
import { UNKNOWN_CASES } from "./unknownCases"
import { SERIES_REPAIR_CASES } from "./seriesRepairCases"

/** Every script written by hand. */
export const ALL_CASES = [
  ...ASKED_AGAIN,
  ...BETWEEN_PAGES,
  ...BLIND_SPOT_CASES,
  ...BOTH_TEXTS,
  ...CASES,
  ...CLOSED_LINE_CASES,
  ...RESTORED_LINE_CASES,
  ...DELETED_TEXT_CASES,
  ...EXCUSE_CASES,
  ...ACCEPTED_LOSS_CASES,
  ...GONE_DATES,
  ...WITH_EVENT,
  ...SHOWN_TASKS,
  ...GONE_WITH_EVENT,
  ...JOINING_CASES,
  ...JOINING_RULE_CASES,
  ...LINE_CASES,
  ...LINE_END_CASES,
  ...NEVER_SET_CASES,
  ...NOT_KEPT_CASES,
  ...OFFER_CASES,
  ...PAGE_CUT_CASES,
  ...REFUSED_CALENDARS,
  ...MERGED_CALENDARS,
  ...REFUSED_THEN_RESTORED,
  ...WITHOUT_LINK,
  ...MOVED_AWAY,
  ...MOVED_TASKS,
  ...MOVED_TO_DELETED,
  ...MOVED_BETWEEN_PAGES,
  ...REMOVED_CALENDARS,
  ...RESTORED_CALENDARS,
  ...RESTORED_VALUES,
  ...RESTORED_SEED_CASES,
  ...SEED_CASES,
  ...LATER_SEED_CASES,
  ...LATE_SEED_CASES,
  ...SERIES_CASES,
  ...SERIES_EDIT_CASES,
  ...SERIES_HIDDEN_CASES,
  ...SERIES_ACCEPTED_CASES,
  ...SERIES_RARE_CASES,
  ...SERIES_SEED_CASES,
  ...FREED_DAY_CASES,
  ...SERIES_PLAN_CASES,
  ...SERIES_CUT_CASES,
  ...SERIES_FAMILY_CASES,
  ...UNKNOWN_CASES,
  ...SERIES_REPAIR_CASES,
  ...LATE_PAGES,
  ...PARTS_OF_CREATIONS,
  ...COPIED_PHONE_CASES,
  ...CUT_CREATIONS,
  ...LOST_ANSWERS,
]
