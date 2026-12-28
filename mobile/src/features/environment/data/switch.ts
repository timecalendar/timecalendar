import { clearQueryRuntime, quiesceQueryRuntime } from "@/api/query-client"
import type { BackendEnvironment } from "@/config/backend-environment"
import { setBackendRuntimeReady } from "@/config/backend-runtime"
import { resetBackendDatabase } from "@/db"
import { logMessage } from "@/firebase"
import {
  type BackendResetJournal,
  clearBackendBoundStorage,
  clearBackendResetJournal,
  writeBackendResetJournal,
} from "@/storage"
import { restartApp } from "@/updates/restart-app"

import { createBackendEnvironmentSwitcher } from "./orchestrator"
import {
  resetCalendarRuntimeState,
  resetDeviceScheduleSurfaces,
  resetNotificationRuntimeState,
  wipeRemovedText,
} from "./participants"
import { getBackendEnvironmentCapability } from "./runtime"
import { resetSessions } from "./session-reset"
import {
  commitSelectedBackendEnvironment,
  getEffectiveBackendEnvironment,
} from "./store"

const switcher = createBackendEnvironmentSwitcher({
  getCapability: getBackendEnvironmentCapability,
  getEffectiveEnvironment: getEffectiveBackendEnvironment,
  writeJournal: writeBackendResetJournal,
  clearJournal: clearBackendResetJournal,
  setRuntimeReady: setBackendRuntimeReady,
  quiesceQueries: quiesceQueryRuntime,
  resetSessions,
  resetDatabase: resetBackendDatabase,
  clearBackendStorage: clearBackendBoundStorage,
  clearQueries: clearQueryRuntime,
  resetCalendar: resetCalendarRuntimeState,
  resetNotifications: resetNotificationRuntimeState,
  resetDeviceSurfaces: resetDeviceScheduleSurfaces,
  wipeRemovedText,
  commitTarget: commitSelectedBackendEnvironment,
  recordSuccess: async (current, target) => {
    logMessage(`backend_environment_switched:${current}->${target}`)
  },
  reload: () => restartApp("environment-switch"),
})

export function switchBackendEnvironment(target: unknown) {
  return switcher.switchTo(target)
}

export function recoverBackendEnvironmentSwitch(journal: BackendResetJournal) {
  return switcher.recover(journal)
}

export function isBackendEnvironmentSwitching(): boolean {
  return switcher.isSwitching()
}

export type { BackendEnvironment }
