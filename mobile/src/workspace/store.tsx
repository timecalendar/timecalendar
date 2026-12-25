import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react"
import { Platform, useWindowDimensions } from "react-native"

import type { EventDate } from "@/features/calendar/data"
import {
  deriveWorkspaceLayout,
  type NativeLayoutMetrics,
  type VerticalHinge,
  type WorkspaceLayout,
} from "@/theme"

import type { CompanionKind, WorkspaceSection } from "./types"

export type WorkspaceState = {
  readonly activeSection: WorkspaceSection
  readonly selectedEventUid: string | null
  /** The date of it that is on screen, for an event that repeats. */
  readonly selectedEventDay?: string | undefined
  readonly focusedDayKey: string | null
  readonly focusVersion: number
  readonly companion: CompanionKind
  readonly sidebarPreferredVisible: boolean
  readonly searchQuery: string
  readonly checklistDrafts: Readonly<Record<string, string>>
  readonly nativeMetrics: NativeLayoutMetrics | null
  readonly androidHinge: VerticalHinge | null
}

export type WorkspaceActions = {
  readonly setActiveSection: (section: WorkspaceSection) => void
  readonly selectEvent: (
    date: EventDate | null,
    options?: {
      readonly dayKey?: string | undefined
      readonly openInspector?: boolean
    },
  ) => void
  readonly focusCalendarDay: (dayKey: string) => void
  readonly setCompanion: (kind: CompanionKind) => void
  readonly toggleCompanion: (kind: Exclude<CompanionKind, "none">) => void
  readonly closeCompanion: () => void
  readonly toggleSidebar: () => void
  readonly setSidebarPreferredVisible: (visible: boolean) => void
  readonly setSearchQuery: (query: string) => void
  readonly setChecklistDraft: (eventUid: string, draft: string) => void
  readonly setNativeMetrics: (metrics: NativeLayoutMetrics | null) => void
  readonly setAndroidHinge: (hinge: VerticalHinge | null) => void
}

const DEFAULT_STATE: WorkspaceState = {
  activeSection: "calendar",
  selectedEventUid: null,
  focusedDayKey: null,
  focusVersion: 0,
  companion: "none",
  sidebarPreferredVisible: true,
  searchQuery: "",
  checklistDrafts: {},
  nativeMetrics: null,
  androidHinge: null,
}

const DEFAULT_LAYOUT: WorkspaceLayout = deriveWorkspaceLayout({
  width: 0,
  height: 0,
  platform: Platform.OS,
})

const NOOP = () => {}

const DEFAULT_ACTIONS: WorkspaceActions = {
  setActiveSection: NOOP,
  selectEvent: NOOP,
  focusCalendarDay: NOOP,
  setCompanion: NOOP,
  toggleCompanion: NOOP,
  closeCompanion: NOOP,
  toggleSidebar: NOOP,
  setSidebarPreferredVisible: NOOP,
  setSearchQuery: NOOP,
  setChecklistDraft: NOOP,
  setNativeMetrics: NOOP,
  setAndroidHinge: NOOP,
}

const WorkspaceStateContext = createContext<WorkspaceState>(DEFAULT_STATE)
const WorkspaceActionsContext = createContext<WorkspaceActions>(DEFAULT_ACTIONS)
const WorkspaceLayoutContext = createContext<WorkspaceLayout>(DEFAULT_LAYOUT)

export function WorkspaceProvider({
  initialSection = "home",
  children,
}: {
  initialSection?: WorkspaceSection | undefined
  children: ReactNode
}) {
  const { width, height } = useWindowDimensions()
  const [state, setState] = useState<WorkspaceState>(() => ({
    ...DEFAULT_STATE,
    activeSection: initialSection,
  }))

  const layout = useMemo(
    () =>
      deriveWorkspaceLayout({
        width,
        height,
        platform: Platform.OS,
        nativeMetrics: state.nativeMetrics,
        androidHinge: state.androidHinge,
        sidebarPreferredVisible: state.sidebarPreferredVisible,
        companionVisible: state.companion !== "none",
      }),
    [
      width,
      height,
      state.nativeMetrics,
      state.androidHinge,
      state.sidebarPreferredVisible,
      state.companion,
    ],
  )

  const actions = useMemo<WorkspaceActions>(
    () => ({
      setActiveSection: (activeSection) => {
        setState((current) => {
          const duplicateCompanion =
            (activeSection === "tasks" && current.companion === "tasks") ||
            (activeSection === "activity" && current.companion === "activity")
          if (current.activeSection === activeSection && !duplicateCompanion) {
            return current
          }
          return {
            ...current,
            activeSection,
            companion: duplicateCompanion ? "none" : current.companion,
          }
        })
      },
      selectEvent: (date, options) => {
        setState((current) => ({
          ...current,
          selectedEventUid: date?.uid ?? null,
          selectedEventDay: date?.day,
          focusedDayKey: options?.dayKey ?? current.focusedDayKey,
          focusVersion:
            options?.dayKey !== undefined
              ? current.focusVersion + 1
              : current.focusVersion,
          companion:
            date === null
              ? current.companion === "inspector"
                ? "none"
                : current.companion
              : options?.openInspector === false
                ? current.companion
                : "inspector",
        }))
      },
      focusCalendarDay: (dayKey) => {
        setState((current) => ({
          ...current,
          focusedDayKey: dayKey,
          focusVersion: current.focusVersion + 1,
        }))
      },
      setCompanion: (companion) => {
        setState((current) =>
          current.companion === companion ? current : { ...current, companion },
        )
      },
      toggleCompanion: (kind) => {
        setState((current) => ({
          ...current,
          companion: current.companion === kind ? "none" : kind,
        }))
      },
      closeCompanion: () => {
        setState((current) =>
          current.companion === "none"
            ? current
            : { ...current, companion: "none" },
        )
      },
      toggleSidebar: () => {
        setState((current) => ({
          ...current,
          sidebarPreferredVisible: !current.sidebarPreferredVisible,
        }))
      },
      setSidebarPreferredVisible: (sidebarPreferredVisible) => {
        setState((current) =>
          current.sidebarPreferredVisible === sidebarPreferredVisible
            ? current
            : { ...current, sidebarPreferredVisible },
        )
      },
      setSearchQuery: (searchQuery) => {
        setState((current) =>
          current.searchQuery === searchQuery
            ? current
            : { ...current, searchQuery },
        )
      },
      setChecklistDraft: (eventUid, draft) => {
        setState((current) => {
          const next = { ...current.checklistDrafts }
          if (draft.length === 0) {
            delete next[eventUid]
          } else {
            next[eventUid] = draft
          }
          return { ...current, checklistDrafts: next }
        })
      },
      setNativeMetrics: (nativeMetrics) => {
        setState((current) => ({ ...current, nativeMetrics }))
      },
      setAndroidHinge: (androidHinge) => {
        setState((current) => {
          if (
            current.androidHinge?.x === androidHinge?.x &&
            current.androidHinge?.width === androidHinge?.width
          ) {
            return current
          }
          return { ...current, androidHinge }
        })
      },
    }),
    [],
  )

  return (
    <WorkspaceLayoutContext.Provider value={layout}>
      <WorkspaceStateContext.Provider value={state}>
        <WorkspaceActionsContext.Provider value={actions}>
          {children}
        </WorkspaceActionsContext.Provider>
      </WorkspaceStateContext.Provider>
    </WorkspaceLayoutContext.Provider>
  )
}

export function useWorkspaceState(): WorkspaceState {
  return useContext(WorkspaceStateContext)
}

export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceActionsContext)
}

export function useWorkspaceLayout(): WorkspaceLayout {
  return useContext(WorkspaceLayoutContext)
}
