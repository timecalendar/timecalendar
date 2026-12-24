import { createServerFn, createServerOnlyFn } from "@tanstack/react-start"
import { getRequest, setResponseHeader } from "@tanstack/react-start/server"
import { z } from "zod"
import {
  expiredSessionCookies,
  readSessionId,
} from "@/lib/session/cookies.server"
import { NO_STORE } from "@/lib/session/noStore"
import { getSessionServices } from "@/lib/session/services.server"
import type {
  DeletionResult,
  DeletionState,
  SignOutResult,
} from "../types/deletion"
import {
  cancelDeletion,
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
const whoSchema = z.object({ person: personSchema })

/** The session of this request. Its answer is never stored. */
const openRequest = createServerOnlyFn(() => {
  for (const [name, value] of Object.entries(NO_STORE))
    setResponseHeader(name, value)
  return {
    sessions: getSessionServices()?.sessions,
    id: readSessionId(getRequest()),
  }
})

const forgetSession = createServerOnlyFn(() =>
  setResponseHeader("Set-Cookie", expiredSessionCookies()),
)

export const getDeletionState = createServerFn({ method: "GET" }).handler(
  async (): Promise<DeletionState> => {
    const { sessions, id } = openRequest()
    if (!sessions) return { status: "notOffered" }
    const state = await readDeletionState(sessions, id)
    // The session ended by itself: the browser keeps nothing of it.
    if (id && state.status === "signedOut") forgetSession()
    return state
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

export const cancelDeletionFn = createServerFn({ method: "POST" })
  .validator(whoSchema)
  .handler(async ({ data }): Promise<void> => {
    const { sessions, id } = openRequest()
    if (sessions) await cancelDeletion(sessions, id, data.person)
  })

export const signOutFn = createServerFn({ method: "POST" })
  .validator(whoSchema)
  .handler(async ({ data }): Promise<SignOutResult> => {
    const { sessions, id } = openRequest()
    if (!sessions) return "signedOut"
    const result = await signOut(sessions, id, data.person)
    if (result === "signedOut") forgetSession()
    return result
  })
