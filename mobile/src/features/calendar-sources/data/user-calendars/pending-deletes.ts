import { useEffect } from "react"
import { AppState } from "react-native"

import { calendarV1ControllerDeleteCalendar } from "@/api/generated/calendars/calendars"
import { ApiError } from "@/api/mutator"
import { onOnlineRegained } from "@/api/query-managers"
import {
  getString,
  isStringArray,
  parseJsonArray,
  remove as removeStorageKey,
  setString,
  STORAGE_KEYS,
} from "@/storage"

import { getByToken } from "./repository"

const MAX_CONCURRENT_DELETES = 4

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

function isPermanentClientError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429
  )
}

export function getPendingServerCalendarDeletes(): string[] {
  return readPendingTokens()
}

/**
 * Durably record a token for server-side deletion WITHOUT starting a network
 * request yet — called write-ahead BEFORE removing the SQLite row so a crash
 * between the two writes never loses the server-delete intent.
 */
export function recordPendingServerCalendarDelete(token: string): void {
  if (token.length === 0) return
  const existing = readPendingTokens()
  if (!existing.includes(token)) {
    writePendingTokens([...existing, token])
  }
}

export function enqueueServerCalendarDelete(token: string): void {
  recordPendingServerCalendarDelete(token)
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

async function flushPendingPass(
  runGeneration: number,
  snapshot: readonly string[],
  offset: number,
): Promise<void> {
  if (runGeneration !== generation) return
  if (offset >= snapshot.length) {
    if (drainAgain) {
      drainAgain = false
      const nextSnapshot = readPendingTokens()
      if (nextSnapshot.length > 0) {
        await flushPendingPass(runGeneration, nextSnapshot, 0)
      }
    }
    return
  }

  const currentPending = new Set(readPendingTokens())
  const chunk = snapshot
    .slice(offset, offset + MAX_CONCURRENT_DELETES)
    .filter((token) => currentPending.has(token))
  if (chunk.length === 0) {
    await flushPendingPass(
      runGeneration,
      snapshot,
      offset + MAX_CONCURRENT_DELETES,
    )
    return
  }
  const settled = await Promise.allSettled(
    chunk.map(async (token) => {
      // If the calendar still exists locally (crash between write-ahead record
      // and SQLite remove, or user re-imported the token), drop the queued
      // server delete instead of erasing an active calendar.
      const stillHeld = await getByToken(token)
      if (stillHeld !== undefined) {
        return token
      }
      try {
        await calendarV1ControllerDeleteCalendar({ token })
        return token
      } catch (error) {
        if (isPermanentClientError(error)) {
          return token
        }
        throw error
      }
    }),
  )
  if (runGeneration !== generation) return

  const resolved = new Set<string>()
  for (const result of settled) {
    if (result.status === "fulfilled") {
      resolved.add(result.value)
    }
  }
  if (resolved.size > 0) {
    const current = readPendingTokens()
    writePendingTokens(current.filter((candidate) => !resolved.has(candidate)))
  }

  await flushPendingPass(
    runGeneration,
    snapshot,
    offset + MAX_CONCURRENT_DELETES,
  )
}

export function drainPendingServerCalendarDeletes(): Promise<void> {
  if (inFlightDrain !== null) {
    drainAgain = true
    return inFlightDrain
  }
  const initialSnapshot = readPendingTokens()
  if (initialSnapshot.length === 0) {
    return Promise.resolve()
  }
  const runGeneration = generation
  const promise = Promise.resolve()
    .then(async () => {
      drainAgain = false
      await flushPendingPass(runGeneration, initialSnapshot, 0)
    })
    .finally(() => {
      if (runGeneration === generation && inFlightDrain === promise) {
        inFlightDrain = null
      }
    })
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
