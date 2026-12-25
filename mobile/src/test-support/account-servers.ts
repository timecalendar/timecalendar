import {
  type DeleteAccountRequest,
  ERROR_STATUS,
  type ErrorCode,
  getPerson,
  type SignInIdentity,
  type SyncRequest,
} from "@timecalendar/client-core/sync"

import type { LoginSession, Tokens } from "@/api/login-server"
import { readClaims } from "@/features/account/data/session/id-token"
import { getIssuer } from "@/features/account/data/session/login-settings"

// The server of the simulator of client-core: the rules of D02 and D11, in memory.
// eslint-disable-next-line no-restricted-imports -- a file of the tests of client-core, which its package does not export
import { createModel } from "../../../client-core/test/sync/simulator/server"
import { withNode } from "./hermes"

// The login server and our server behind `fetch`, for the tests of a phone that is
// whole: its session, its engine, its storage and its calls are the real ones.

const ISSUER = getIssuer()
const PAGE_SIZE = 500

export type Student = {
  readonly identity: SignInIdentity
  /** Another session at each call, as a sign-in gives. */
  readonly open: () => { session: LoginSession; tokens: Tokens }
}

/** What our server was asked, and for whom. */
export type Request = {
  readonly route: string
  readonly person: string
  readonly body: unknown
  /** The code of an error, null when it worked. */
  readonly error: string | null
}

const toPart = (value: unknown) =>
  btoa(JSON.stringify(value))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")

const readSubject = (token: string): string => String(readClaims(token)?.sub)

export const toResponse = (
  status: number,
  body: unknown,
  retryAfter?: number,
) =>
  ({
    status,
    headers: {
      get: (name: string) =>
        name === "retry-after" && retryAfter !== undefined
          ? String(retryAfter)
          : null,
    },
    text: () => Promise.resolve(body === null ? "" : JSON.stringify(body)),
  }) as unknown as Response

export function createAccountServers({ pageSize = PAGE_SIZE } = {}) {
  const model = withNode(
    createModel({
      now: Date.now,
      newId: () => globalThis.crypto.randomUUID(),
      pageSize,
    }),
  )
  const requests: Request[] = []
  /** The refresh tokens that still work, and whose they are. */
  const sessions = new Map<string, string>()
  /** The deleted accounts, and whose they were. */
  const deletedAccounts = new Map<string, string>()
  let count = 0

  const openSession = (subject: string): Tokens => {
    count += 1
    const refreshToken = `refresh-${subject}-${count}`
    sessions.set(refreshToken, subject)
    const claims = { iss: ISSUER, sub: subject, jti: refreshToken }
    return {
      accessToken: `e30.${toPart(claims)}.x`,
      refreshToken,
      idToken: null,
      expiresIn: 300,
    }
  }

  function serveLogin(url: string, form: URLSearchParams): Response {
    if (url.endsWith("/revoke")) {
      sessions.delete(form.get("token") ?? "")
      return toResponse(200, null)
    }
    const subject = sessions.get(form.get("refresh_token") ?? "")
    if (subject === undefined)
      return toResponse(400, { error: "invalid_grant" })
    const { accessToken, refreshToken, expiresIn } = openSession(subject)
    return toResponse(200, {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: expiresIn,
    })
  }

  /** A request about an account that is not the one of this student. */
  function refuse(
    person: string,
    account: string,
  ): { error: ErrorCode } | null {
    const read = model.readAccount(person)
    if ("error" in read) return read
    const { answer } = read
    if (answer.status === "closed") return { error: "ACCOUNT_DELETED" }
    return answer.account?.id === account
      ? null
      : { error: "ACCOUNT_NOT_STARTED" }
  }

  /**
   * `ACCOUNT_DELETED` is only for the account that the request names, when it was the
   * one of this student (design.md, step 2). The model says it for any other one too.
   */
  function nameDeleted<T extends object>(
    served: T,
    person: string,
    body: unknown,
  ): T | { error: ErrorCode } {
    const named = (body as { account?: string } | null)?.account
    const isDeleted = "error" in served && served.error === "ACCOUNT_DELETED"
    if (!isDeleted || !named || deletedAccounts.get(named) === person)
      return served
    return {
      error: deletedAccounts.has(named)
        ? "OTHER_ACCOUNT"
        : "ACCOUNT_NOT_STARTED",
    }
  }

  function endSessions(subject: string, kept?: string): void {
    for (const [refreshToken, of] of sessions)
      if (of === subject && refreshToken !== kept) sessions.delete(refreshToken)
  }

  function endSessionsOf({ identity }: Student): void {
    for (const [refreshToken, subject] of sessions)
      if (getPerson(ISSUER, subject) === identity.person)
        sessions.delete(refreshToken)
  }

  function ask(
    route: string,
    person: string,
    body: unknown,
    token: string,
  ): { answer: unknown } | { error: ErrorCode } {
    switch (route) {
      case "DELETE /v1/account": {
        const { account, appleConfirmation } = body as DeleteAccountRequest
        const refused = refuse(person, account)
        if (refused) return refused
        if (
          appleConfirmation !== null &&
          getPerson(ISSUER, readSubject(appleConfirmation)) !== person
        )
          return { error: "OTHER_PERSON" }
        model.deleteAccount(person)
        deletedAccounts.set(account, person)
        endSessions(readSubject(token))
        return { answer: { apple: "skipped" } }
      }
      case "POST /v1/account/sign-out-others": {
        const refused = refuse(person, (body as { account: string }).account)
        if (refused) return refused
        endSessions(readSubject(token), String(readClaims(token)?.jti))
        return { answer: { currentSessionKept: true } }
      }
      case "GET /v1/account":
        return model.readAccount(person)
      case "POST /v1/account":
        return model.startAccount(person, body as { person: string })
      case "POST /v1/account/calendar-matches":
        return model.matchCalendars(
          person,
          body as { account: string; tokens: string[] },
        )
      case "POST /v1/sync":
        return model.sync(person, body as SyncRequest)
      default:
        throw new Error(`No route ${route}`)
    }
  }

  function serve(url: string, init: RequestInit = {}): Response {
    const text = typeof init.body === "string" ? init.body : ""
    if (url.startsWith(ISSUER))
      return serveLogin(url, new URLSearchParams(text))
    const { pathname } = new URL(url)
    // Asked without a token.
    if (pathname.startsWith("/v1/closed-accounts/")) {
      const closed = deletedAccounts.has(pathname.split("/").at(-1) ?? "")
      return toResponse(200, { closed })
    }
    const { Authorization } = init.headers as Record<string, string>
    const token = (Authorization ?? "").replace("Bearer ", "")
    const person = getPerson(ISSUER, readSubject(token))
    const route = `${init.method ?? "GET"} ${pathname}`
    const body: unknown = text === "" ? null : JSON.parse(text)
    const served = nameDeleted(ask(route, person, body, token), person, body)
    const error = "error" in served ? served.error : null
    requests.push({ route, person, body, error })
    return "error" in served
      ? toResponse(ERROR_STATUS[served.error], {
          statusCode: ERROR_STATUS[served.error],
          code: served.error,
          message: "",
        })
      : toResponse(200, served.answer)
  }

  return {
    model,
    requests,
    serve,
    /** From another device. The sessions of the student end with it. */
    deleteAccount: (student: Student) => {
      const { person } = student.identity
      const read = model.readAccount(person)
      if ("answer" in read && read.answer.account)
        deletedAccounts.set(read.answer.account.id, person)
      model.deleteAccount(person)
      endSessionsOf(student)
    },
    endSessionsOf,
    /** The login server no longer knows the session. */
    endSession: (refreshToken: string) => void sessions.delete(refreshToken),
    isOpen: (refreshToken: string) => sessions.has(refreshToken),
    createStudent: (
      subject: string,
      shown: Omit<SignInIdentity, "person">,
    ): Student => ({
      identity: { ...shown, person: getPerson(ISSUER, subject) },
      open: () => {
        const tokens = openSession(subject)
        const { refreshToken } = tokens
        return {
          session: {
            issuer: ISSUER,
            clientId: "timecalendar-mobile",
            refreshToken,
          },
          tokens,
        }
      },
    }),
  }
}

export type AccountServers = ReturnType<typeof createAccountServers>
