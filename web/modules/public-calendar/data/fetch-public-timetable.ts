import { ENV_VARS } from "@/lib/constants/env-vars"
import {
  isPlausibleToken,
  parseSyncResponse,
} from "@/modules/public-calendar/helpers/parse.ts"
import type { PublicTimetable } from "@/modules/public-calendar/helpers/types.ts"
import { env } from "next-runtime-env"

export type PublicTimetableResult =
  | { status: "ok"; timetable: PublicTimetable }
  | { status: "not-found" }
  | { status: "error" }

/**
 * Loads a shared calendar and its events through `POST /calendars/sync` — the
 * same read the apps use, with the token in the JSON body rather than in a URL
 * path where it would end up in access logs.
 *
 * Never throws for HTTP or parsing failures, and never puts the token in an
 * error: the page renders a not-found or error state from the result.
 */
export async function fetchPublicTimetable(
  token: string,
  signal?: AbortSignal,
): Promise<PublicTimetableResult> {
  if (!isPlausibleToken(token)) return { status: "not-found" }

  const backendUrl = env(ENV_VARS.NEXT_PUBLIC_BACKEND_URL)
  if (!backendUrl) return { status: "error" }

  let response: Response
  try {
    response = await fetch(`${backendUrl.replace(/\/+$/, "")}/calendars/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ tokens: [token] }),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal,
    })
  } catch (error) {
    // Let React Query see its own cancellation; everything else is an error.
    if (signal?.aborted) throw error
    return { status: "error" }
  }

  if (response.status === 400 || response.status === 404) {
    return { status: "not-found" }
  }
  if (!response.ok) return { status: "error" }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return { status: "error" }
  }

  const timetable = parseSyncResponse(payload, token)
  return timetable ? { status: "ok", timetable } : { status: "not-found" }
}
