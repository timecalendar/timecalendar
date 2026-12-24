import { useRouter } from "@tanstack/react-router"
import { useRef, useState } from "react"
import type { SignInNotice } from "@/lib/session/returnPath"
import type {
  DeletionProblem,
  DeletionStep,
} from "../components/DeletionDialogUI"
import type { Outcome } from "../components/OutcomeUI"
import { useDeleteAccount, useSignOut } from "../data/queries/accountDeletion"
import type {
  DeletionResult,
  DeletionState,
  SignOutResult,
} from "../types/deletion"

const OUTCOME_OF_NOTICE: Partial<Record<SignInNotice, Outcome>> = {
  failed: "signInFailed",
  unavailable: "signInUnavailable",
}

/** Longer than a double press: the second press must not skip Apple. */
const DOUBLE_PRESS = 500

/** The dialog opens by itself when the student comes back from Apple. */
const firstStep = (
  state: DeletionState,
  notice?: SignInNotice,
): DeletionStep | null => {
  if (state.status !== "signedIn" || state.account.status !== "open")
    return null
  if (notice === "otherPerson") return "apple"
  return state.isAppleConfirmed ? "confirm" : null
}

/** The steps of a deletion, and what the page says afterwards. */
export function useDeletion(state: DeletionState, notice?: SignInNotice) {
  const router = useRouter()
  const [first] = useState(() => firstStep(state, notice))
  const [isOpen, setIsOpen] = useState(first !== null)
  const [step, setStep] = useState<DeletionStep>(first ?? "confirm")
  const [problem, setProblem] = useState<DeletionProblem | null>(
    notice === "otherPerson" ? "otherPerson" : null,
  )
  const [outcome, setOutcome] = useState<Outcome | null>(
    (notice && OUTCOME_OF_NOTICE[notice]) ?? null,
  )

  const appleSince = useRef(0)
  const askApple = () => {
    appleSince.current = Date.now()
    setStep("apple")
  }

  const finish = (next: Outcome) => {
    setIsOpen(false)
    setOutcome(next)
    void router.invalidate()
  }

  const onDeletion = (result: DeletionResult) => {
    if (result.status === "failed") return setProblem("failed")
    if (result.status === "otherPerson") {
      setProblem("otherPerson")
      return askApple()
    }
    if (result.status === "deleted")
      return finish(result.apple === "withdrawn" ? "deleted" : "deletedApple")
    return finish(result.status)
  }
  const onSignOut = (result: SignOutResult) => {
    if (result === "signedOut") return finish("signedOut")
    return finish(
      result === "changed" ? "signOutChanged" : "signOutUnavailable",
    )
  }
  const deletion = useDeleteAccount(onDeletion)
  const signingOut = useSignOut(onSignOut)

  const remove = (withApple: boolean) => {
    if (state.status !== "signedIn" || state.account.status !== "open") return
    setProblem(null)
    deletion.mutate({
      person: state.person,
      account: state.account.id,
      withApple,
    })
  }
  const isAppleConfirmed = state.status === "signedIn" && state.isAppleConfirmed

  return {
    outcome,
    signOut: () => {
      if (state.status === "signedIn") signingOut.mutate(state.person)
    },
    isSigningOut: signingOut.isPending,
    open: () => {
      setOutcome(null)
      setProblem(null)
      setStep("confirm")
      setIsOpen(true)
    },
    retry: () => {
      setOutcome(null)
      void router.invalidate()
    },
    dialog: {
      isOpen,
      step,
      problem,
      isAppleConfirmed,
      isDeleting: deletion.isPending,
      onCancel: () => setIsOpen(false),
      onConfirm: () => {
        if (isAppleConfirmed) return remove(true)
        setProblem(null)
        return askApple()
      },
      onSkipApple: () => {
        if (Date.now() - appleSince.current >= DOUBLE_PRESS) remove(false)
      },
    },
  }
}
