import "@/lib/zod-setup"
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start"
import { getRequest, setResponseHeader } from "@tanstack/react-start/server"
import { z } from "zod"
import {
  expiredSessionCookies,
  isPageLoad,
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
  const request = getRequest()
  return {
    sessions: getSessionServices()?.sessions,
    id: readSessionId(request),
    isPage: isPageLoad(request),
  }
})

export const getDeletionState = createServerFn({ method: "GET" }).handler(
  async (): Promise<DeletionState> => {
    const { sessions, id, isPage } = openRequest()
    if (!sessions) return { status: "notOffered" }
    const state = await readDeletionState(sessions, id)
    // The session ended by itself: the browser keeps nothing of it.
    if (id && isPage && state.status === "signedOut")
      setResponseHeader("Set-Cookie", expiredSessionCookies())
    return state
  },
)

export const deleteAccountFn = createServerFn({ method: "POST" })
  .validator(deletionSchema)
  .handler(async ({ data }): Promise<DeletionResult> => {
    const { sessions, id } = openRequest()
    if (!sessions) return { status: "notOffered" }
    return deleteAccount(sessions, id, data)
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
    return signOut(sessions, id, data.person)
  })
