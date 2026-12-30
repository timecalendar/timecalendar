import { HttpStatus } from "@nestjs/common"
import { Request, Response } from "express"
import { USER_SYNC_WORK_DEADLINE_MS } from "modules/calendar-sync/calendar-sync.constants"
import { CalendarSyncAbortError } from "modules/calendar-sync/models/calendar-sync-context"
import { SerializedCalendarsPayload } from "modules/calendar/services/calendar.service"

/**
 * Runs a user's sync with a signal that stops its work when the client leaves
 * or when the deadline passes.
 */
export const withSyncAbortSignal = async <T>(
  request: Request,
  response: Response,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const controller = new AbortController()
  const abortForDisconnect = () => {
    if (!response.writableEnded) {
      controller.abort(new CalendarSyncAbortError("client_cancelled"))
    }
  }
  const abortForDeadline = () =>
    controller.abort(new CalendarSyncAbortError("deadline"))
  const deadline = setTimeout(abortForDeadline, USER_SYNC_WORK_DEADLINE_MS)
  request.once("aborted", abortForDisconnect)
  response.once("close", abortForDisconnect)

  try {
    return await run(controller.signal)
  } finally {
    clearTimeout(deadline)
    request.off("aborted", abortForDisconnect)
    response.off("close", abortForDisconnect)
  }
}

export type SyncMode = "sync" | "swr" | "cache-only"

export const SYNC_MODE_HEADER = "x-sync-mode"
export const SYNC_REVALIDATING_HEADER = "X-Sync-Revalidating"

/**
 * Parses `X-Sync-Mode` without rejecting unknown values: older servers ignore
 * unknown headers and newer ones safely fall back to synchronous refresh.
 */
export const parseSyncMode = (
  header: string | string[] | undefined,
): SyncMode => {
  const raw = Array.isArray(header) ? header[0] : header
  const normalized = raw?.trim().toLowerCase()
  if (normalized === "swr" || normalized === "cache-only") return normalized
  return "sync"
}

export const sendSerializedCalendars = (
  response: Response,
  status: number,
  payload: SerializedCalendarsPayload,
): void => {
  response.setHeader("ETag", payload.etag)
  if (payload.revalidating) {
    response.setHeader(SYNC_REVALIDATING_HEADER, "1")
  }
  if (typeof response.vary === "function") {
    response.vary("Accept-Encoding")
  } else {
    response.setHeader("Vary", "Accept-Encoding")
  }
  if (payload.notModified) {
    response.status(HttpStatus.NOT_MODIFIED).end()
    return
  }
  response.setHeader("Content-Type", "application/json; charset=utf-8")
  if (payload.encoding !== "identity") {
    response.setHeader("Content-Encoding", payload.encoding)
  }
  response.setHeader("Content-Length", payload.body.byteLength)
  response.status(status).end(payload.body)
}
