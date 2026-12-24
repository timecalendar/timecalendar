import { useMutation } from "@tanstack/react-query"
import {
  cancelDeletionFn,
  deleteAccountFn,
  signOutFn,
} from "../accountDeletionServerFns"
import type { DeletionResult, SignOutResult } from "../../types/deletion"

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

export const useDeleteAccount = ({
  onResult,
  onNoAnswer,
}: Answers<DeletionResult>) =>
  useMutation({
    mutationFn: (data: DeleteAccountInput) => deleteAccountFn({ data }),
    networkMode: "always",
    onSuccess: onResult,
    onError: onNoAnswer,
  })

/** Forgets the confirmation of Apple. Without an answer, it ends by itself. */
export const useCancelDeletion = () =>
  useMutation({
    mutationFn: (person: string) => cancelDeletionFn({ data: { person } }),
    networkMode: "always",
  })

/** Signs out the person this page shows, and nobody else. */
export const useSignOut = ({ onResult, onNoAnswer }: Answers<SignOutResult>) =>
  useMutation({
    mutationFn: (person: string) => signOutFn({ data: { person } }),
    networkMode: "always",
    onSuccess: onResult,
    onError: onNoAnswer,
  })
