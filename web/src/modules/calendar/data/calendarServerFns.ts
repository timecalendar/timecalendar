import { CalendarsApi, SchoolsApi } from "@timecalendar/api-client"
import { createServerFn } from "@tanstack/react-start"
import { createApiInstance } from "@/lib/api"
import { isValidCalendarToken, MAX_CALENDARS } from "../store/calendarStore"
import { normalizeIcalUrl } from "../helpers/icalUrl"
import { parseSyncedCalendars } from "./parseSyncedCalendars"

// The workspace talks to the backend through these server functions: the
// browser never needs CORS access to the API, and calendar tokens and iCal URLs
// travel in POST bodies, never in a URL a proxy or a log could keep.

type UnknownRecord = Record<string, unknown>
const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const SCHOOL_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

const optionalText = (value: unknown, max: number, field: string) => {
  if (value === undefined || value === null || value === "") return undefined
  if (typeof value !== "string" || value.length > max)
    throw new Error(`Invalid ${field}`)
  return value.trim() || undefined
}

const schoolId = (value: unknown) => {
  if (typeof value !== "string" || !SCHOOL_ID_RE.test(value))
    throw new Error("Invalid school id")
  return value
}

/** The user-facing message for a backend failure; never the raw response. */
function toUserError(error: unknown, fallback: string): Error {
  const status =
    isRecord(error) && isRecord(error.response)
      ? error.response.status
      : undefined
  if (status === 404) return new Error("Calendrier introuvable.")
  if (status === 400 || status === 422)
    return new Error(
      "Ce lien n'a pas pu être importé. Vérifiez qu'il s'agit bien d'un lien iCal public.",
    )
  if (status === 429)
    return new Error("Trop de requêtes. Réessayez dans un instant.")
  return new Error(fallback)
}

export const syncCalendarsFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const tokens = isRecord(input) ? input.tokens : undefined
    if (
      !Array.isArray(tokens) ||
      tokens.length === 0 ||
      tokens.length > MAX_CALENDARS ||
      !tokens.every(
        (token): token is string =>
          typeof token === "string" && isValidCalendarToken(token),
      )
    )
      throw new Error("Invalid calendar tokens")
    return { tokens: [...new Set(tokens)] }
  })
  .handler(async ({ data }) => {
    try {
      const response = await createApiInstance(CalendarsApi).syncCalendars({
        tokens: data.tokens,
      })
      return parseSyncedCalendars(response.data)
    } catch (error) {
      throw toUserError(
        error,
        "La synchronisation a échoué. Vos cours en cache restent affichés.",
      )
    }
  })

export const createCalendarFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    if (!isRecord(input)) throw new Error("Invalid calendar")
    const url =
      typeof input.url === "string" ? normalizeIcalUrl(input.url) : null
    if (!url) throw new Error("Invalid calendar URL")
    return {
      url,
      name: optionalText(input.name, 120, "name"),
      schoolId:
        input.schoolId === undefined ? undefined : schoolId(input.schoolId),
      schoolName: optionalText(input.schoolName, 200, "school name"),
      gradeName: optionalText(input.gradeName, 120, "grade name"),
    }
  })
  .handler(async ({ data }) => {
    try {
      const { data: created } = await createApiInstance(
        CalendarsApi,
      ).createCalendar({
        url: data.url,
        name: data.name ?? data.gradeName,
        customData: null,
        // The backend accepts either a school id or a free school name.
        ...(data.schoolId
          ? { schoolId: data.schoolId }
          : data.schoolName
            ? { schoolName: data.schoolName }
            : {}),
      })
      if (!isRecord(created) || typeof created.token !== "string")
        throw new Error("Malformed response")
      // The new calendar's metadata and first events, in the same round trip.
      // If only the follow-up sync fails, still return the created token so the
      // caller saves it instead of orphaning a backend calendar on retry.
      try {
        const { data: synced } = await createApiInstance(
          CalendarsApi,
        ).syncCalendars({ tokens: [created.token] })
        return {
          token: created.token,
          synced: parseSyncedCalendars(synced),
        }
      } catch {
        return {
          token: created.token,
          synced: [],
        }
      }
    } catch (error) {
      throw toUserError(
        error,
        "Impossible d'importer ce calendrier pour le moment. Réessayez plus tard.",
      )
    }
  })

export type SchoolGroup = {
  text: string
  value: string
  children: SchoolGroup[]
}

const parseGroups = (value: unknown, depth = 0): SchoolGroup[] =>
  Array.isArray(value) && depth < 6
    ? value
        .filter(isRecord)
        .filter(
          (group) =>
            typeof group.text === "string" && typeof group.value === "string",
        )
        .slice(0, 2000)
        .map((group) => ({
          text: (group.text as string).slice(0, 200),
          value: (group.value as string).slice(0, 200),
          children: parseGroups(group.children, depth + 1),
        }))
    : []

export const findSchoolGroupsFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({
    schoolId: schoolId(isRecord(input) ? input.schoolId : undefined),
  }))
  .handler(async ({ data }) => {
    try {
      const { data: response } = await createApiInstance(
        SchoolsApi,
      ).findSchoolGroups(data.schoolId)
      return parseGroups(isRecord(response) ? response.groups : undefined)
    } catch {
      // Schools without an API listing answer with an error: the dialog then
      // offers the export assistant and an iCal link instead.
      return []
    }
  })

export const getSchoolGroupsIcalUrlFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    if (!isRecord(input)) throw new Error("Invalid groups")
    const { groups } = input
    if (
      !Array.isArray(groups) ||
      groups.length === 0 ||
      groups.length > 50 ||
      !groups.every(
        (group): group is string =>
          typeof group === "string" && group.length > 0 && group.length <= 200,
      )
    )
      throw new Error("Invalid groups")
    return { schoolId: schoolId(input.schoolId), groups }
  })
  .handler(async ({ data }) => {
    try {
      const { data: response } = await createApiInstance(
        SchoolsApi,
      ).getSchoolGroupsIcalUrl(data.schoolId, { groups: data.groups })
      const url =
        isRecord(response) && typeof response.url === "string"
          ? normalizeIcalUrl(response.url)
          : null
      if (!url) throw new Error("Malformed response")
      return { url }
    } catch (error) {
      throw toUserError(
        error,
        "Impossible de générer le lien de ces groupes pour le moment.",
      )
    }
  })
