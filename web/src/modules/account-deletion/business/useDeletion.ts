import { useRouter } from "@tanstack/react-router"
import { useRef, useState } from "react"
import type { SignInNotice } from "@/lib/session/returnPath"
import type {
  DeletionProblem,
  DeletionStep,
} from "../components/DeletionDialogUI"
import type { Outcome } from "../components/OutcomeUI"
import {
  type Deleted,
  useCancelDeletion,
  useDeleteAccount,
  useRemoval,
  useSignOut,
} from "../data/queries/accountDeletion"
import { openSignOut } from "../data/thisBrowser"
import type { DeletionState } from "../types/deletion"

const OUTCOME_OF_NOTICE: Record<SignInNotice, Outcome> = {
  failed: "signInFailed",
  unavailable: "signInUnavailable",
  otherPerson: "appleOtherPerson",
  changed: "changed",
}

/** Longer than a double press: the second press must not skip Apple. */
const DOUBLE_PRESS = 500

/** The steps of a deletion, and what the page says afterwards. */
export function useDeletion(state: DeletionState, notice?: SignInNotice) {
  const router = useRouter()
  const student = state.status === "signedIn" ? state : null
  // Until the confirmation is used or cancelled: Apple is asked again then.
  const [isAppleOver, setIsAppleOver] = useState(false)
  const isAppleConfirmed = student?.isAppleConfirmed === true && !isAppleOver
  // The dialog opens by itself when the student comes back from Apple. An
  // address with a notice never opens it: anybody can sign in before a reload.
  const [isOpen, setIsOpen] = useState(
    !notice && isAppleConfirmed && student?.account.status === "open",
  )
  const [step, setStep] = useState<DeletionStep>("confirm")
  const [problem, setProblem] = useState<DeletionProblem | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(
    notice ? OUTCOME_OF_NOTICE[notice] : null,
  )

  const appleSince = useRef(0)
  const askApple = () => {
    appleSince.current = Date.now()
    setStep("apple")
  }

  const show = (next: Outcome | null) => {
    setIsOpen(false)
    setOutcome(next)
  }
  const finish = async (next: Outcome | null) => {
    show(next)
    // Or a reload would say "nothing was deleted" after a deletion.
    if (notice) await router.navigate({ to: ".", search: {}, replace: true })
    await router.invalidate()
  }

  /** Whose deleted account can still be in this browser. */
  const [left, setLeft] = useState<Deleted | null>(null)
  const removal = useRemoval((isRemoved) => {
    if (isRemoved) setLeft(null)
  })
  const deletion = useDeleteAccount({
    onResult: (result) => {
      setIsAppleOver(true)
      if (result.status === "failed") return setProblem("failed")
      if (result.status === "otherPerson") {
        setProblem("otherPerson")
        return askApple()
      }
      if (result.status === "deleted") {
        if (!result.isRemovedHere) setLeft(student)
        return void finish(
          result.apple === "withdrawn" ? "deleted" : "deletedApple",
        )
      }
      // The page itself says that there is no account.
      return void finish(result.status === "none" ? null : result.status)
    },
    // Without network, reading the page again would only replace these words.
    onNoAnswer: () => {
      setIsAppleOver(true)
      show("unknown")
    },
  })
  const cancellation = useCancelDeletion()
  const signingOut = useSignOut({
    onResult: (result) => {
      if (result === "kept") return openSignOut()
      if (result === "signedOut") return void finish("signedOut")
      return void finish(
        result === "changed" ? "signOutChanged" : "signOutUnavailable",
      )
    },
    onNoAnswer: () => show("signOutUnavailable"),
  })

  const remove = (withApple: boolean) => {
    if (student?.account.status !== "open") return
    setProblem(null)
    deletion.mutate({
      person: student.person,
      session: student.session,
      account: student.account.id,
      withApple,
    })
  }

  return {
    outcome,
    signOut: () => {
      if (student) signingOut.mutate(student.person)
    },
    isSigningOut: signingOut.isPending,
    /** Set while some of the deleted account can still be in this browser. */
    removal: left && {
      isRunning: removal.isPending,
      retry: () => removal.mutate(left),
    },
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
      session: student?.session ?? "",
      address: student?.address ?? null,
      isOpen,
      step,
      problem,
      isAppleConfirmed,
      isDeleting: deletion.isPending,
      onCancel: () => {
        setIsOpen(false)
        if (!student || !isAppleConfirmed) return
        setIsAppleOver(true)
        cancellation.mutate(student.person)
      },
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
