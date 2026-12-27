// Native-chrome wrapper seam. Each module under src/components/chrome/ is the
// single import site for one alpha native-chrome API; the chrome-boundary lint
// rule (oxlint.config.mts) forbids importing those APIs anywhere else. Feature
// and route code imports `@/components/chrome`, never the alpha packages — when
// they churn (they're all alpha), the blast radius is this directory. This is
// the roadmap step-10 insurance against alpha churn.

export {
  AndroidRoundDays,
  type AndroidRoundDaysProps,
} from "@/components/chrome/android-round-days"
export {
  AndroidDateButtonContent,
  type AndroidDateButtonContentProps,
} from "@/components/chrome/android-date-button"
export {
  AndroidIconTextButtonContent,
  type AndroidIconTextButtonContentProps,
} from "@/components/chrome/android-icon-text-button"
export {
  AndroidNumberField,
  AndroidNumberFieldContent,
  type AndroidNumberFieldProps,
} from "@/components/chrome/android-number-field"
export {
  AndroidSelectField,
  type AndroidSelectFieldOption,
  type AndroidSelectFieldProps,
} from "@/components/chrome/android-select-field"
export {
  type FilterChipItem,
  FilterChipRow,
  type FilterChipRowProps,
} from "@/components/chrome/filter-chip-row"
export {
  FloatingAction,
  type FloatingActionProps,
} from "@/components/chrome/floating-action"
export {
  useFloatingTabBarCover,
  useTabReselect,
} from "@/components/chrome/floating-tab-bar-context"
export { FloatingTabsHost } from "@/components/chrome/floating-tabs-host"
export {
  GlassSurface,
  useGlassAvailable,
  useReduceTransparency,
} from "@/components/chrome/glass-surface"
export {
  type HeaderAction,
  type HeaderActionOptions,
  useHeaderActions,
} from "@/components/chrome/header-action"
export { headerMenuItem } from "@/components/chrome/header-menu-item"
export {
  type HeaderMenu,
  type HeaderMenuAction,
  type HeaderMenuSection,
  HeaderToolbar,
  type HeaderToolbarAction,
  type HeaderToolbarProps,
} from "@/components/chrome/header-toolbar"
export {
  IosMenuRow,
  type IosMenuRowOption,
  type IosMenuRowProps,
  useIosMenuRowIndent,
} from "@/components/chrome/ios-menu-row"
export {
  IosStepper,
  type IosStepperProps,
} from "@/components/chrome/ios-stepper"
export { NativeTabs } from "@/components/chrome/native-tabs"
export {
  NativeTextEntryDialog,
  type NativeTextEntryDialogIds,
  type NativeTextEntryDialogProps,
} from "@/components/chrome/native-text-entry-dialog"
export {
  PaneHeader,
  type PaneHeaderProps,
} from "@/components/chrome/pane-header"
export {
  buildCompactRootScreenOptions,
  useHeaderOverlapInset,
} from "@/components/chrome/root-screen-options"
export {
  modalRoute,
  pageRoute,
  type RoutePlatform,
  SheetCornerRadius,
  type SheetDetent,
  sheetRoute,
  statusBarRoute,
} from "@/components/chrome/route-presets"
export {
  SegmentedControl,
  type SegmentedControlOption,
  type SegmentedControlProps,
} from "@/components/chrome/segmented-control"
export {
  SheetHeader,
  type SheetHeaderAction,
  type SheetHeaderProps,
} from "@/components/chrome/sheet-header"
export { TabBarOverlay } from "@/components/chrome/tab-bar-overlay"
export {
  type CompanionTabItem,
  type WorkspaceCalendarToggle,
  WorkspaceCompanionBar,
  type WorkspaceNavDestination,
  WorkspaceNavigationRail,
  WorkspaceSidebar,
  WorkspaceSidebarToggle,
  WorkspaceTopBar,
  type WorkspaceUtilityAction,
} from "@/components/chrome/workspace-chrome"

// @expo/ui — wrapper landed (A2 / TIM-131). The Settings screen is the first
// `@expo/ui` consumer (discharging the theming-D6 deferral), so the boundary-only
// note became a real wrapper body: `expo-ui.tsx` is the single import site for
// `@expo/ui` (the universal `Picker`), enforced by the chrome lint
// boundary. The wrapper stays thin — only the controls a consumer needs are
// re-exported; the OS-chromed picker is not force-themed (ADR 010, design D4).
//
// Second consumer (B2 / TIM-133): `DateTimePicker`, the native date/time control
// from the `@expo/ui/community/datetime-picker` subpath — `@expo/ui`'s OWN
// SwiftUI/Compose control, NOT `@react-native-community/datetimepicker` (it only
// mirrors the RNC prop types), so no new dependency. Same wrapper, same ADR-010
// universal posture; the control choice is recorded in ADR 012. The exported
// `DateTimePicker` is the device-local wrapper (date-time-picker.tsx, ADR 066).
export {
  DateTimePicker,
  type DateTimePickerProps,
} from "@/components/chrome/date-time-picker"
export {
  type MenuAction,
  type MenuComponentRef,
  MenuView,
  Picker,
} from "@/components/chrome/expo-ui"
export {
  FullWidthMenuView,
  type FullWidthMenuViewProps,
} from "@/components/chrome/full-width-menu-view"
export {
  type ListPalette,
  type PageSurface,
  PageSurfaceContext,
  useListPalette,
  usePageSurface,
} from "@/components/chrome/list-palette"
export { NativeErrorNotice } from "@/components/chrome/native-error-notice"
export type { NativeIcon } from "@/components/chrome/native-icons"
export {
  NativeList,
  NativeListAlert,
  NativeListChoiceRow,
  NativeListRow,
  type NativeListRowAccessory,
  type NativeListRowProps,
  NativeListSection,
  NativeListSwitchRow,
  NativeListTimeRow,
} from "@/components/chrome/native-list"
export { NativeListHeader } from "@/components/chrome/native-list-header"
export {
  NativeListNumericEditor,
  type NativeListNumericEditorIds,
  type NativeListNumericEditorProps,
  type NativeListNumericEditorRange,
} from "@/components/chrome/native-list-numeric-editor"
export {
  NativeListRadioDialog,
  type NativeListRadioDialogHint,
} from "@/components/chrome/native-list-radio-dialog"
