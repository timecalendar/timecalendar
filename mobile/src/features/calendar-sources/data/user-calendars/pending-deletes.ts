import { useEffect } from "react"
import { AppState } from "react-native"

import { calendarV1ControllerDeleteCalendar } from "@/api/generated/calendars/calendars"
import { onOnlineRegained } from "@/api/query-managers"
import {
  getString,
  isStringArray,
  parseJsonArray,
  remove as removeStorageKey,
  setString,
  STORAGE_KEYS,
} from "@/storage"

let inFlightDrain: Promise<void> | null = null
let drainAgain = false
let generation = 0

function readPendingTokens(): string[] {
  return parseJsonArray<string>(
    getString(STORAGE_KEYS.pendingCalendarDeletes),
    isStringArray,
  ).filter((token) => token.length > 0)
}

function writePendingTokens(tokens: readonly string[]): void {
  if (tokens.length === 0) {
    removeStorageKey(STORAGE_KEYS.pendingCalendarDeletes)
    return
  }
  setString(STORAGE_KEYS.pendingCalendarDeletes, JSON.stringify(tokens))
}

export function getPendingServerCalendarDeletes(): string[] {
  return readPendingTokens()
}

export function enqueueServerCalendarDelete(token: string): void {
  if (token.length === 0) return
  const existing = readPendingTokens()
  if (!existing.includes(token)) {
    writePendingTokens([...existing, token])
  }
  void drainPendingServerCalendarDeletes()
}

export function cancelPendingServerCalendarDelete(token: string): void {
  if (token.length === 0) return
  const existing = readPendingTokens()
  const filtered = existing.filter((candidate) => candidate !== token)
  if (filtered.length !== existing.length) {
    writePendingTokens(filtered)
  }
}

async function flushPendingBatch(runGeneration: number): Promise<void> {
  const pending = readPendingTokens()
  if (pending.length === 0 || runGeneration !== generation) return

  const settled = await Promise.allSettled(
    pending.map(async (token) => {
      await calendarV1ControllerDeleteCalendar({ token })
      return token
    }),
  )
  if (runGeneration !== generation) return

  const succeeded = new Set<string>()
  for (const result of settled) {
    if (result.status === "fulfilled") {
      succeeded.add(result.value)
    }
  }
  if (succeeded.size > 0) {
    const current = readPendingTokens()
    writePendingTokens(current.filter((candidate) => !succeeded.has(candidate)))
  }

  if (drainAgain && runGeneration === generation) {
    drainAgain = false
    await flushPendingBatch(runGeneration)
  }
}

export function drainPendingServerCalendarDeletes(): Promise<void> {
  if (inFlightDrain !== null) {
    drainAgain = true
    return inFlightDrain
  }
  const runGeneration = generation
  const promise = (async () => {
    try {
      drainAgain = false
      await flushPendingBatch(runGeneration)
    } finally {
      if (runGeneration === generation) {
        inFlightDrain = null
      }
    }
  })()
  inFlightDrain = promise
  return promise
}

export function resetPendingServerCalendarDeletesState(): void {
  generation += 1
  inFlightDrain = null
  drainAgain = false
}

// App-lifetime runtime mounted in RootLayout alongside StartupSync: flushes any
// queued server-side calendar deletions on launch, on reconnect, and on
// foreground return so offline deletions always converge on the backend.
export function usePendingCalendarDeletesRuntime(): void {
  useEffect(() => {
    void drainPendingServerCalendarDeletes()
    const unsubscribeOnline = onOnlineRegained(() => {
      void drainPendingServerCalendarDeletes()
    })
    const appStateSubscription = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active") {
          void drainPendingServerCalendarDeletes()
        }
      },
    )
    return () => {
      unsubscribeOnline()
      appStateSubscription.remove()
    }
  }, [])
}
