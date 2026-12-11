import { requireNativeView, requireOptionalNativeModule } from "expo"
import type { ComponentType } from "react"
import {
  Platform,
  type StyleProp,
  StyleSheet,
  type ViewProps,
  type ViewStyle,
} from "react-native"

import { useWorkspaceActions, type WorkspaceActions } from "./store"
import { useWorkspaceNavigation } from "./use-workspace-navigation"

const MODULE_NAME = "TimeCalendarLayoutMetrics"
const VIEW_NAME = "KeyboardCommands"

export type WorkspaceKeyboardCommand =
  | "search"
  | "newPersonalEvent"
  | "toggleSidebar"
  | "section:home"
  | "section:calendar"
  | "section:tasks"
  | "section:activity"
  | "section:subjects"
  | "closeCompanion"

export type WorkspaceKeyboardCommandHandlers = {
  readonly toggleCompanion: WorkspaceActions["toggleCompanion"]
  readonly openPersonalEventForm: () => void
  readonly toggleSidebar: WorkspaceActions["toggleSidebar"]
  readonly setActiveSection: WorkspaceActions["setActiveSection"]
  readonly closeCompanion: WorkspaceActions["closeCompanion"]
}

type NativeKeyboardCommandEvent = {
  readonly nativeEvent: {
    readonly command?: string | undefined
  }
}

type KeyboardCommandsViewProps = {
  readonly pointerEvents?: ViewProps["pointerEvents"]
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
  readonly onCommand: (event: NativeKeyboardCommandEvent) => void
}

function hasNativeModule(): boolean {
  try {
    return requireOptionalNativeModule(MODULE_NAME) != null
  } catch {
    return false
  }
}

function resolveNativeView(): ComponentType<KeyboardCommandsViewProps> | null {
  if (!hasNativeModule()) return null
  try {
    return requireNativeView<KeyboardCommandsViewProps>(MODULE_NAME, VIEW_NAME)
  } catch {
    return null
  }
}

const NativeKeyboardCommandsView =
  Platform.OS === "ios" ? resolveNativeView() : null

/**
 * Pure dispatcher mapping native iPadOS/macOS keyboard command identifiers
 * emitted by `KeyboardCommandsView` onto workspace actions and navigation.
 * Returns `true` when the command was recognized and handled.
 */
export function dispatchWorkspaceKeyboardCommand(
  command: string,
  handlers: WorkspaceKeyboardCommandHandlers,
): boolean {
  switch (command) {
    case "search":
      handlers.toggleCompanion("search")
      return true
    case "newPersonalEvent":
      handlers.openPersonalEventForm()
      return true
    case "toggleSidebar":
      handlers.toggleSidebar()
      return true
    case "section:home":
      handlers.setActiveSection("home")
      return true
    case "section:calendar":
      handlers.setActiveSection("calendar")
      return true
    case "section:tasks":
      handlers.setActiveSection("tasks")
      return true
    case "section:activity":
      handlers.setActiveSection("activity")
      return true
    case "section:subjects":
      handlers.setActiveSection("subjects")
      return true
    case "closeCompanion":
      handlers.closeCompanion()
      return true
    default:
      return false
  }
}

/**
 * Invisible native responder view wiring iPadOS and Apple Silicon Mac hardware
 * keyboard shortcuts into the adaptive workspace shell. Degrades cleanly to
 * `null` on Android, Jest, web, or older native binaries.
 */
export function WorkspaceKeyboardShortcuts() {
  const actions = useWorkspaceActions()
  const workspaceNav = useWorkspaceNavigation()

  if (Platform.OS !== "ios" || NativeKeyboardCommandsView === null) {
    return null
  }

  return (
    <NativeKeyboardCommandsView
      testID="workspace-keyboard-shortcuts"
      pointerEvents="none"
      style={styles.hidden}
      onCommand={({ nativeEvent }) => {
        if (nativeEvent != null && typeof nativeEvent.command === "string") {
          dispatchWorkspaceKeyboardCommand(nativeEvent.command, {
            toggleCompanion: actions.toggleCompanion,
            openPersonalEventForm: () => workspaceNav.openPersonalEventForm(),
            toggleSidebar: actions.toggleSidebar,
            setActiveSection: actions.setActiveSection,
            closeCompanion: actions.closeCompanion,
          })
        }
      }}
    />
  )
}

const styles = StyleSheet.create({
  hidden: {
    position: "absolute",
    width: 0,
    height: 0,
  },
})
