import { useMutation } from "@tanstack/react-query"
import { findSignedIn } from "@/lib/session/signedIn"
import { removeSignedIn } from "@/modules/sync/session/accountMarker"
import {
  cancelDeletionFn,
  deleteAccountFn,
  signOutFn,
} from "../accountDeletionServerFns"
import { readDeletionResult } from "../deletionResult"
import type { DeletionResult, SignOutResult } from "../../types/deletion"
import { keepsAccountOf, removeDeleted } from "../thisBrowser"

// `networkMode: "always"`: by default, a request made without network waits and
// goes by itself later, when the student thinks of something else.
//
// An answer can come after the next sign-in of this browser. So our server clears
// no cookie in it: the page takes away the sign-in of its request, and only that
// one.

export interface DeleteAccountInput {
  person: string
  account: string
  withApple: boolean
}

export interface Answers<T> {
  onResult: (result: T) => void
  /** The answer did not arrive: the request may have done its work or not. */
  onNoAnswer: () => void
}

/** Who the page shows, and the sign-in that it is about. */
export type Shown = { person: string; session: string }

/** Just before a request: the student can be signed in again since the page loaded. */
const readNow = ({ person, session }: Shown): Shown => {
  const now = findSignedIn(document.cookie)
  return { person, session: now?.person === person ? now.signIn : session }
}

const removeHere = ({ person, session }: Shown) =>
  removeDeleted(person, session).then(
    () => true,
    () => false,
  )

/** `left` is set when some of the account can still be here. */
export const useDeleteAccount = ({
  onResult,
  onNoAnswer,
}: Answers<DeletionResult & { left: Shown | null }>) =>
  useMutation({
    mutationFn: async ({
      session,
      ...data
    }: DeleteAccountInput & { session: string }) => {
      const now = readNow({ person: data.person, session })
      const result = readDeletionResult(await deleteAccountFn({ data }))
      if (result.status !== "deleted") return { ...result, left: null }
      removeSignedIn(now.session)
      return { ...result, left: (await removeHere(now)) ? null : now }
    },
    networkMode: "always",
    onSuccess: onResult,
    onError: onNoAnswer,
  })

/** Tries again to take a deleted account out of this browser. */
export const useRemoval = (onResult: (isRemoved: boolean) => void) =>
  useMutation({
    mutationFn: removeHere,
    networkMode: "always",
    onSuccess: onResult,
  })

/** Forgets the confirmation of Apple. Without an answer, it ends by itself. */
export const useCancelDeletion = () =>
  useMutation({
    mutationFn: (person: string) => cancelDeletionFn({ data: { person } }),
    networkMode: "always",
  })

/**
 * Signs out the person this page shows, and nobody else. "kept" when this browser
 * keeps their account: without its calendar, a sign-out would leave it here.
 */
export const useSignOut = ({
  onResult,
  onNoAnswer,
}: Answers<SignOutResult | "kept">) =>
  useMutation({
    mutationFn: async (shown: Shown) => {
      const { person } = shown
      if (await keepsAccountOf(person)) return "kept" as const
      const { session } = readNow(shown)
      const result = await signOutFn({ data: { person } })
      if (result === "signedOut") removeSignedIn(session)
      return result
    },
    networkMode: "always",
    onSuccess: onResult,
    onError: onNoAnswer,
  })
