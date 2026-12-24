import { ACCOUNT_LIMITS } from "../limits"
import { cleanText } from "../subjects"

export type TaskTextError = "textRequired" | "textTooLong"

/** The text to save: trimmed, and never cut. "" when there is none. */
export const cleanTaskText = (typed: string): string =>
  cleanText(typed, Number.POSITIVE_INFINITY) ?? ""

/**
 * Null when the text can be saved. The phone accepts any text; an account refuses
 * a longer one, counted in code points once it is cleaned.
 */
export function validateTaskText(typed: string): TaskTextError | null {
  const text = cleanTaskText(typed)
  if (text === "") return "textRequired"
  return Array.from(text).length > ACCOUNT_LIMITS.texts.task.text
    ? "textTooLong"
    : null
}

/** "2/5" on a class. */
export type TaskCount = { done: number; total: number }

/** Null without any task: nothing is shown then. */
export const taskCountOf = (
  tasks: readonly { done: boolean }[],
): TaskCount | null =>
  tasks.length === 0
    ? null
    : { done: tasks.filter(({ done }) => done).length, total: tasks.length }
