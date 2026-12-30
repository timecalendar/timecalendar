// Feature barrel — the public surface the onboarding screens consume. No import
// cycle: the data/ and store/ sub-barrels import @/api/generated / @/storage,
// never each other or this barrel (mirroring the personal-events data/form two-
// sub-barrel pattern).
export {
  hasRestoredSchoolSelectionCache,
  persistOptions,
  restoreSchoolSelectionCache,
  type SchoolExportGuideReference,
  type SchoolGroupNode,
  type SchoolGroupsQuery,
  type SchoolListItem,
  type SchoolsQuery,
  shouldDehydrateQuery,
  subscribeSchoolSelectionCache,
  useSchoolGroups,
  useSchools,
} from "./data"
export {
  clearSelection,
  getSelection,
  hasSelection,
  type SchoolSelection,
  selectGroup,
  selectSchool,
  useSelectedSchool,
} from "./store"
export { SchoolSelectionPersistenceProvider } from "./ui/school-selection-persistence-provider"
