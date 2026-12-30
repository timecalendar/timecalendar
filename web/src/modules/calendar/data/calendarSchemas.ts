import "@/lib/zod-setup"
import { IMPORT_FAILURE_REASONS } from "@timecalendar/client-core/import-recovery"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { z } from "zod"
import { isValidCalendarToken } from "../business/calendarToken"
import { cleanPastedLink } from "../business/icalUrl"
import { MAX_CALENDARS } from "../store/workspaceDefaults"

// Input schemas of the calendar server functions. Their inputs come from the
// browser: they are checked again on the server before reaching the API.

const SCHOOL_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

const schoolId = z.string().regex(SCHOOL_ID_RE)

/** Blank or missing → undefined; otherwise a trimmed string of at most `max`. */
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((value) => value?.trim() || undefined)

/** A text longer than any link still gets its explanation from the API. */
const PASTED_MAX_LENGTH = 20_000

const calendarToken = z.string().refine(isValidCalendarToken)

const ETAG_MAX_LENGTH = 256
// Printable ASCII without CR/LF so forwarding to `If-None-Match` cannot inject headers.
const ETAG_RE = /^[\x21-\x7E ]+$/

export const syncModeSchema = z.enum(["sync", "swr", "cache-only"])
export type SyncMode = z.infer<typeof syncModeSchema>

export const syncCalendarsInput = z
  .object({
    // Undoing a removal can bring a workspace over its limit.
    tokens: z
      .array(calendarToken)
      .min(1)
      .max(2 * MAX_CALENDARS),
    etag: z.string().min(1).max(ETAG_MAX_LENGTH).regex(ETAG_RE).optional(),
    mode: syncModeSchema.optional(),
  })
  .transform(({ tokens, etag, mode }) => ({
    tokens: [...new Set(tokens)],
    ...(etag ? { etag } : {}),
    ...(mode && mode !== "sync" ? { mode } : {}),
  }))

export const renameCalendarInput = z.object({
  token: calendarToken,
  name: z.string().trim().min(1).max(CALENDAR_NAME_MAX_LENGTH),
})

export const createCalendarInput = z.object({
  url: z.string().max(PASTED_MAX_LENGTH).transform(cleanPastedLink),
  name: optionalText(CALENDAR_NAME_MAX_LENGTH),
  schoolId: schoolId.optional(),
  schoolName: optionalText(200),
  gradeName: optionalText(CALENDAR_NAME_MAX_LENGTH),
  firstFailure: z.enum(IMPORT_FAILURE_REASONS).optional(),
})

export const findSchoolGroupsInput = z.object({ schoolId })

export const schoolGroupsIcalUrlInput = z.object({
  schoolId,
  groups: z.array(z.string().min(1).max(200)).min(1).max(50),
})

/**
 * A server-function validator for `schema`. A rejected input throws `message`
 * only: the error never echoes the input (tokens, links) back.
 */
export const validateWith =
  <S extends z.ZodType>(schema: S, message: string) =>
  (input: unknown): z.output<S> => {
    const result = schema.safeParse(input)
    if (!result.success) throw new Error(message)
    return result.data
  }
