import { useState } from "react"
import type {
  KeptAccountAnswer,
  KeptAccountQuestion,
} from "../data/accountSource"
import { useAction } from "./useAction"

type Choice = "cancel" | "remove"

/** The two answers to the question about the other account, one at a time. */
export function useKeptAccount({
  unsent,
  onCancel,
  onRemove,
}: Omit<KeptAccountQuestion, "identity">) {
  const { isRunning, run } = useAction()
  const [choice, setChoice] = useState<Choice | null>(null)
  const [last, setLast] = useState<{
    unsent: number | null
    problem: "failed" | "notCleaned" | null
    /** Once a part was removed, "nothing is removed" is false. */
    isHalfway: boolean
    /** How many answers came that did not end the question. */
    answers: number
  }>({ unsent, problem: null, isHalfway: false, answers: 0 })
  const [isDone, setIsDone] = useState(false)

  const choose =
    (chosen: Choice, act: () => Promise<KeptAccountAnswer>) => () =>
      void run(async () => {
        setChoice(chosen)
        const answer = await act()
        // The buttons stay off until the page is replaced.
        if (answer.status === "done") return setIsDone(true)
        setLast((before) => ({
          unsent: answer.status === "ask" ? answer.unsent : before.unsent,
          problem: answer.status === "ask" ? null : answer.status,
          isHalfway: before.isHalfway || answer.status === "notCleaned",
          answers: before.answers + 1,
        }))
      })

  return {
    ...last,
    running: isRunning || isDone ? choice : null,
    cancel: choose("cancel", onCancel),
    remove: choose("remove", () => onRemove(last.unsent)),
  }
}
