import { createServerFn, createServerOnlyFn } from "@tanstack/react-start"
import { getRequest, setResponseHeader } from "@tanstack/react-start/server"
import { z } from "zod"
import {
  SESSION_COOKIE,
  expiredCookie,
  readCookie,
} from "@/lib/session/cookies.server"
import { NO_STORE } from "@/lib/session/noStore"
import { getSessionServices } from "@/lib/session/services.server"
import type {
  DeletionResult,
  DeletionState,
  SignOutResult,
} from "../types/deletion"
import {
  deleteAccount,
  readDeletionState,
  signOut,
} from "./accountDeletion.server"

// What the page can ask of the web server. src/start.ts refuses these calls
// from another site.

const personSchema = z.string().regex(/^[0-9a-f]{32}$/)
const deletionSchema = z.object({
  person: personSchema,
  account: z.uuid(),
  withApple: z.boolean(),
})
const signOutSchema = z.object({ person: personSchema })

/** The session of this request. Its answer is never stored. */
const openRequest = createServerOnlyFn(() => {
  for (const [name, value] of Object.entries(NO_STORE))
    setResponseHeader(name, value)
  return {
    sessions: getSessionServices()?.sessions,
    id: readCookie(getRequest(), SESSION_COOKIE),
  }
})

const forgetSession = createServerOnlyFn(() =>
  setResponseHeader("Set-Cookie", expiredCookie(SESSION_COOKIE)),
)

export const getDeletionState = createServerFn({ method: "GET" }).handler(
  (): Promise<DeletionState> | DeletionState => {
    const { sessions, id } = openRequest()
    return sessions ? readDeletionState(sessions, id) : { status: "notOffered" }
  },
)

export const deleteAccountFn = createServerFn({ method: "POST" })
  .validator(deletionSchema)
  .handler(async ({ data }): Promise<DeletionResult> => {
    const { sessions, id } = openRequest()
    if (!sessions) return { status: "notOffered" }
    const result = await deleteAccount(sessions, id, data)
    if (result.status === "deleted") forgetSession()
    return result
  })

export const signOutFn = createServerFn({ method: "POST" })
  .validator(signOutSchema)
  .handler(async ({ data }): Promise<SignOutResult> => {
    const { sessions, id } = openRequest()
    if (!sessions) return "signedOut"
    const result = await signOut(sessions, id, data.person)
    if (result === "signedOut") forgetSession()
    return result
  })
