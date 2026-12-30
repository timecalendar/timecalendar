import { isValid } from "date-fns/isValid"
import { parseISO } from "date-fns/parseISO"

import {
  getString,
  remove,
  setString,
  STORAGE_KEYS,
  useParsedStoredString,
} from "@/storage"

import type { UserCalendar } from "./types"

/** Why the server can no longer read the classes of a calendar. */
export interface RefreshProblem {
  state: "link_dead" | "school_silent"
  /** The last time the school gave classes. An ISO instant. */
  since: string
  /** The link still opens, and holds no class: it can also be the end of the classes. */
  isEmpty: boolean
  /** False while only waiting helps. */
  needsNewLink: boolean
}

interface StoredProblem extends RefreshProblem {
  /** The student closed the notice, or opened the page of the calendar. */
  isRead: boolean
}

export type RefreshProblems = ReadonlyMap<string, StoredProblem>

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/** Null for what this version does not understand: then the app says nothing. */
export function readRefreshProblem(value: unknown): RefreshProblem | null {
  if (!isObject(value)) return null
  const { state, since, isEmpty, needsNewLink } = value
  if (state !== "link_dead" && state !== "school_silent") return null
  if (typeof since !== "string") return null
  const date = parseISO(since)
  if (!isValid(date)) return null
  return {
    state,
    // Written again: an impossible offset passes here, and no screen can show it.
    since: date.toISOString(),
    isEmpty: isEmpty === true,
    needsNewLink: needsNewLink === true,
  }
}

// Kept as text beside the calendars and not in their table: each refresh tells it
// again, and an account does not need it.
function parseProblems(raw: string | undefined): RefreshProblems {
  const problems = new Map<string, StoredProblem>()
  if (raw === undefined) return problems
  try {
    const stored: unknown = JSON.parse(raw)
    if (!isObject(stored)) return problems
    for (const [calendarId, value] of Object.entries(stored)) {
      const problem = readRefreshProblem(value)
      if (problem)
        problems.set(calendarId, {
          ...problem,
          isRead: (value as Partial<StoredProblem>).isRead === true,
        })
    }
  } catch {
    // Unreadable: the next refresh writes it again.
  }
  return problems
}

export const readRefreshProblems = () =>
  parseProblems(getString(STORAGE_KEYS.calendarRefreshProblems))

function writeProblems(problems: RefreshProblems): void {
  if (problems.size > 0)
    setString(
      STORAGE_KEYS.calendarRefreshProblems,
      JSON.stringify(Object.fromEntries(problems)),
    )
  else if (getString(STORAGE_KEYS.calendarRefreshProblems) !== undefined)
    remove(STORAGE_KEYS.calendarRefreshProblems)
}

/**
 * What a refresh of every calendar said, by calendar id. One that is absent works
 * again. A problem that was read stays read, until there is something else to do.
 */
export function saveRefreshProblems(
  problems: ReadonlyMap<string, RefreshProblem>,
): void {
  const before = readRefreshProblems()
  writeProblems(
    new Map(
      [...problems].map(([calendarId, problem]) => {
        const known = before.get(calendarId)
        const isSame =
          known?.state === problem.state &&
          known.needsNewLink === problem.needsNewLink
        return [
          calendarId,
          { ...problem, isRead: isSame && known.isRead },
        ] as const
      }),
    ),
  )
}

export function markRefreshProblemsRead(calendarIds: readonly string[]): void {
  const problems = readRefreshProblems()
  if (!calendarIds.some((id) => problems.get(id)?.isRead === false)) return
  const read = new Set(calendarIds)
  writeProblems(
    new Map(
      [...problems].map(([id, problem]) => [
        id,
        read.has(id) ? { ...problem, isRead: true } : problem,
      ]),
    ),
  )
}

export function forgetRefreshProblem(calendarId: string): void {
  const problems = new Map(readRefreshProblems())
  if (problems.delete(calendarId)) writeProblems(problems)
}

export const hasRefreshProblem = (calendarId: string): boolean =>
  readRefreshProblems().has(calendarId)

/** By calendar id. A calendar that the server no longer has says that instead. */
export const useRefreshProblems = (): RefreshProblems =>
  useParsedStoredString(STORAGE_KEYS.calendarRefreshProblems, parseProblems)

/** A calendar without new classes for longer can have stopped too, even unsaid. */
const WORKING_DAYS = 5

/** Whether the school gave its classes lately. Each opening of the app asks for them. */
export const hasRecentClasses = (lastUpdatedAt: Date): boolean =>
  lastUpdatedAt.getTime() > Date.now() - WORKING_DAYS * 24 * 60 * 60 * 1000

const schoolOf = ({ schoolId, schoolName }: UserCalendar) =>
  schoolId ?? schoolName?.trim().toLowerCase() ?? ""

/**
 * Another calendar of the same school that still gets its classes, and did after this one
 * stopped. Then this one is probably of an earlier year.
 */
export function findWorkingCalendar(
  stopped: UserCalendar,
  calendars: readonly UserCalendar[],
  problems: RefreshProblems,
): UserCalendar | undefined {
  const problem = problems.get(stopped.id)
  const school = schoolOf(stopped)
  if (!problem || school === "") return undefined
  return calendars.find(
    (other) =>
      other.id !== stopped.id &&
      schoolOf(other) === school &&
      !other.unavailableSince &&
      !problems.has(other.id) &&
      hasRecentClasses(other.lastUpdatedAt) &&
      other.lastUpdatedAt.getTime() > Date.parse(problem.since),
  )
}
