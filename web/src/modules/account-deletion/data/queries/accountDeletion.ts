import { useMutation } from "@tanstack/react-query"
import {
  cancelDeletionFn,
  deleteAccountFn,
  signOutFn,
} from "../accountDeletionServerFns"
import type { DeletionResult, SignOutResult } from "../../types/deletion"
import { keepsAccountOf, removeDeleted } from "../thisBrowser"

// `networkMode: "always"`: by default, a request made without network waits and
// goes by itself later, when the student thinks of something else.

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

export type Deleted = { person: string; session: string }

const removeHere = ({ person, session }: Deleted) =>
  removeDeleted(person, session).then(
    () => true,
    () => false,
  )

/** `isRemovedHere` is false when some of the account can still be here. */
export const useDeleteAccount = ({
  onResult,
  onNoAnswer,
}: Answers<DeletionResult & { isRemovedHere: boolean }>) =>
  useMutation({
    mutationFn: async ({
      session,
      ...data
    }: DeleteAccountInput & { session: string }) => {
      const result = await deleteAccountFn({ data })
      const isRemovedHere =
        result.status !== "deleted" ||
        (await removeHere({ person: data.person, session }))
      return { ...result, isRemovedHere }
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
    mutationFn: async (person: string) =>
      (await keepsAccountOf(person))
        ? ("kept" as const)
        : signOutFn({ data: { person } }),
    networkMode: "always",
    onSuccess: onResult,
    onError: onNoAnswer,
  })
