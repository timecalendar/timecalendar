import { CalendarsApi, SchoolsApi } from "@timecalendar/api-client"
import { readImportFailure } from "@timecalendar/client-core/import-recovery"
import { createServerFn } from "@tanstack/react-start"
import { createApiInstance, IMPORT_TIMEOUT_MS } from "@/lib/api"
import type { CalendarImport } from "../types"
import { isValidCalendarToken } from "../business/calendarToken"
import { normalizeIcalUrl } from "../business/icalUrl"
import {
  createCalendarInput,
  findSchoolGroupsInput,
  renameCalendarInput,
  schoolGroupsIcalUrlInput,
  syncCalendarsInput,
  validateWith,
} from "./calendarSchemas"
import { parseCalendarRefresh } from "./mappers/calendarRefresh"
import { mapSchoolGroups } from "./mappers/schools"

// The workspace talks to the backend through these server functions: the
// browser never needs CORS access to the API, and calendar tokens and iCal URLs
// travel in POST bodies, never in a URL a proxy or a log could keep.

type UnknownRecord = Record<string, unknown>
const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** The message the server returns when no calendar exists behind a token. */
export const CALENDAR_NOT_FOUND_MESSAGE = "Calendrier introuvable."

/** The message of a rejected token list. */
export const INVALID_TOKENS_MESSAGE = "Invalid calendar tokens"

const responseStatus = (error: unknown) =>
  isRecord(error) && isRecord(error.response)
    ? error.response.status
    : undefined

const DEFAULT_BAD_REQUEST_MESSAGE =
  "Ce lien n'a pas pu être importé. Vérifiez qu'il s'agit bien d'un lien iCal public."

/** The user-facing message for a backend failure; never the raw response. */
function toUserError(
  error: unknown,
  fallback: string,
  badRequestMessage = DEFAULT_BAD_REQUEST_MESSAGE,
): Error {
  const status = responseStatus(error)
  if (status === 404) return new Error(CALENDAR_NOT_FOUND_MESSAGE)
  if (status === 400 || status === 422) return new Error(badRequestMessage)
  if (status === 429)
    return new Error("Trop de requêtes. Réessayez dans un instant.")
  return new Error(fallback)
}

const syncTokens = async (
  tokens: string[],
  options?: { staleWhileRevalidate?: boolean },
) => {
  const { data } = await createApiInstance(
    CalendarsApi,
  ).syncCalendarsWithStatuses({
    tokens,
    ...(options?.staleWhileRevalidate ? { staleWhileRevalidate: true } : {}),
  })
  return parseCalendarRefresh(data, tokens)
}

// Not `syncCalendarsFn`: a page opened before this name existed expects a bare
// list from that one, and must get an error rather than another shape.
export const refreshCalendarsFn = createServerFn({ method: "POST" })
  .validator(validateWith(syncCalendarsInput, INVALID_TOKENS_MESSAGE))
  .handler(({ data }) =>
    syncTokens(data.tokens, {
      staleWhileRevalidate: data.staleWhileRevalidate,
    }).catch((error: unknown) => {
      throw toUserError(
        error,
        "L’actualisation a échoué. Vos cours déjà enregistrés restent affichés.",
      )
    }),
  )

const IMPORT_FAILED_MESSAGE =
  "Impossible d'importer ce calendrier pour le moment. Réessayez plus tard."

/** The answer to a link that gave no calendar, which the student can often repair. */
const importFailureOf = (error: unknown) =>
  isRecord(error) && isRecord(error.response)
    ? readImportFailure(error.response.data)
    : null

// Not `createCalendarFn`: a page opened before this name existed expects a token
// from that one, and must get an error rather than a reason.
export const importCalendarFn = createServerFn({ method: "POST" })
  .validator(validateWith(createCalendarInput, "Invalid calendar"))
  .handler(async ({ data }): Promise<CalendarImport> => {
    const answer = await createApiInstance(CalendarsApi)
      .createCalendar(
        {
          url: data.url,
          name: data.name ?? data.gradeName,
          customData: null,
          firstFailure: data.firstFailure,
          // The backend needs a school id or a school name. An empty name means no school.
          ...(data.schoolId
            ? { schoolId: data.schoolId }
            : { schoolName: data.schoolName ?? "" }),
        },
        { timeout: IMPORT_TIMEOUT_MS },
      )
      .then(({ data: response }) => ({ created: response as unknown }))
      .catch((error: unknown) => {
        const failure = importFailureOf(error)
        if (failure) return { failure }
        throw toUserError(error, IMPORT_FAILED_MESSAGE)
      })
    if ("failure" in answer) return { created: null, failure: answer.failure }
    const { created } = answer
    if (
      !isRecord(created) ||
      typeof created.token !== "string" ||
      !isValidCalendarToken(created.token)
    )
      throw new Error(IMPORT_FAILED_MESSAGE)
    const { token } = created
    // The new calendar's metadata and first events, in the same round trip.
    // If only the follow-up sync fails, still return the created token so the
    // caller saves it instead of orphaning a backend calendar on retry.
    const synced = await syncTokens([token]).then(
      ({ calendars }) => calendars,
      () => [],
    )
    return { created: { token, synced }, failure: null }
  })

export const renameCalendarFn = createServerFn({ method: "POST" })
  .validator(validateWith(renameCalendarInput, "Invalid calendar rename"))
  .handler(async ({ data }) => {
    const fallback =
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard."
    const updated = await createApiInstance(CalendarsApi)
      .renameCalendar(data.token, { name: data.name })
      .then(({ data: response }) => response as unknown)
      .catch((error: unknown) => {
        throw toUserError(
          error,
          fallback,
          "Ce nom de calendrier n'est pas valide.",
        )
      })
    if (!isRecord(updated) || typeof updated.name !== "string")
      throw new Error(fallback)
    const name = updated.name.trim()
    if (!name) throw new Error(fallback)
    return { name }
  })

export const findSchoolGroupsFn = createServerFn({ method: "POST" })
  .validator(validateWith(findSchoolGroupsInput, "Invalid school id"))
  .handler(({ data }) =>
    createApiInstance(SchoolsApi)
      .findSchoolGroups(data.schoolId)
      .then(({ data: response }) =>
        mapSchoolGroups(isRecord(response) ? response.groups : undefined),
      )
      // Schools without an API listing answer with an error: the dialog then
      // offers the export assistant and an iCal link instead.
      .catch(() => []),
  )

export const getSchoolGroupsIcalUrlFn = createServerFn({ method: "POST" })
  .validator(validateWith(schoolGroupsIcalUrlInput, "Invalid groups"))
  .handler(async ({ data }) => {
    const fallback =
      "Impossible de générer le lien de ces groupes pour le moment."
    const response = await createApiInstance(SchoolsApi)
      .getSchoolGroupsIcalUrl(data.schoolId, { groups: data.groups })
      .then(({ data: body }) => body as unknown)
      .catch((error: unknown) => {
        throw toUserError(error, fallback)
      })
    const url =
      isRecord(response) && typeof response.url === "string"
        ? normalizeIcalUrl(response.url)
        : null
    if (!url) throw new Error(fallback)
    return { url }
  })
