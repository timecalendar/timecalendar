// The search feature's persisted client state: recent searches (MMKV through
// the @/storage seam).
export {
  clearRecentSearches,
  getRecentSearches,
  MAX_RECENT_SEARCHES,
  parseRecentSearches,
  recordRecentSearch,
  removeRecentSearch,
  useRecentSearches,
  withRecentSearch,
} from "./recent-searches"
