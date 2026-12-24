import { useMutation } from "@tanstack/react-query"
import { deleteAccountFn, signOutFn } from "../accountDeletionServerFns"
import type { DeletionResult, SignOutResult } from "../../types/deletion"

export interface DeleteAccountInput {
  person: string
  account: string
  withApple: boolean
}

/** Deletes the account. Without an answer, nobody knows whether it did. */
export const useDeleteAccount = (onResult: (result: DeletionResult) => void) =>
  useMutation({
    mutationFn: (data: DeleteAccountInput) => deleteAccountFn({ data }),
    onSuccess: onResult,
    onError: () => onResult({ status: "unknown" }),
  })

/** Signs out the person this page shows, and nobody else. */
export const useSignOut = (onResult: (result: SignOutResult) => void) =>
  useMutation({
    mutationFn: (person: string) => signOutFn({ data: { person } }),
    onSuccess: onResult,
    onError: () => onResult("unavailable"),
  })
