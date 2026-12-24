import { useState } from "react"
import type { KeptAccountAnswer } from "@/modules/sync/session/accountSession"
import type { KeptAccountQuestion } from "../data/accountSource"
import { reloadPage } from "./reloadPage"
import { useAction } from "./useAction"

type Choice = "cancel" | "remove"

/**
 * The two answers to the question about the other account, one at a time. The
 * page is loaded again once the question is over.
 */
export function useKeptAccount({
  unsent,
  cancel,
  remove,
}: Omit<KeptAccountQuestion, "identity">) {
  const { isRunning, run } = useAction()
  const [choice, setChoice] = useState<Choice | null>(null)
  const [last, setLast] = useState<{
    unsent: number | null
    problem: "failed" | "notCleaned" | null
    /** How many answers came that did not end the question. */
    answers: number
  }>({ unsent, problem: null, answers: 0 })

  const choose =
    (chosen: Choice, act: () => Promise<KeptAccountAnswer | void>) => () =>
      void run(async () => {
        setChoice(chosen)
        const answer = await act()
        if (!answer || answer.status === "done") return reloadPage()
        setLast((before) => ({
          unsent: answer.status === "ask" ? answer.unsent : before.unsent,
          problem: answer.status === "ask" ? null : answer.status,
          answers: before.answers + 1,
        }))
      })

  return {
    ...last,
    running: isRunning ? choice : null,
    cancel: choose("cancel", cancel),
    remove: choose("remove", () => remove(last.unsent)),
  }
}
