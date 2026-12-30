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

export const sendSerializedCalendars = (
  response: Response,
  status: number,
  { body, encoding }: SerializedCalendarsPayload,
): void => {
  response.setHeader("Content-Type", "application/json; charset=utf-8")
  if (typeof response.vary === "function") {
    response.vary("Accept-Encoding")
  } else {
    response.setHeader("Vary", "Accept-Encoding")
  }
  if (encoding !== "identity") {
    response.setHeader("Content-Encoding", encoding)
  }
  response.setHeader("Content-Length", body.byteLength)
  response.status(status).end(body)
}
