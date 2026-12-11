// The search feature's data sub-barrel: the pure fold/match/ranking engine, the
// exam detector, the relative-day label and the reactive offline index over
// @/db. The ui/ screen consumes this sibling sub-barrel directly (B-2).
export { type DayLabel, dayLabel } from "./day-label"
export {
  buildSearchDocuments,
  type ChecklistRow,
  type HiddenEventsInput,
  isSearchable,
  type PersonalEventRow,
  type SearchChecklistItem,
  type SearchDocument,
  type SearchField,
  type SearchSources,
  type SyncedEventRow,
} from "./documents"
export {
  type ChecklistMatch,
  countHiddenPastMatches,
  DEFAULT_SEARCH_FILTERS,
  hasContentFilter,
  type HighlightedText,
  isUnfiltered,
  MAX_HITS_PER_GROUP,
  NO_SEARCH_FILTERS,
  SEARCH_FILTERS,
  type SearchFilter,
  type SearchFilters,
  type SearchGroup,
  type SearchHit,
  type SearchRequest,
  type SearchResults,
  type SearchSection,
  searchDocuments,
  snippetAround,
  toggleSearchFilter,
} from "./engine"
export { hasExamKeyword, isExamEvent } from "./exam"
export {
  foldString,
  foldText,
  type FoldedText,
  mergeRanges,
  queryTokens,
  sourceRange,
  type TextRange,
} from "./fold"
export { type SearchIndex, useSearchIndex } from "./hooks"
