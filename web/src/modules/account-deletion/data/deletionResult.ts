import type { DeletionResult } from "../types/deletion"

type Apple = Extract<DeletionResult, { status: "deleted" }>["apple"]

const APPLE: Record<Apple, true> = {
  withdrawn: true,
  failed: true,
  skipped: true,
}
const NOT_DELETED: Record<
  Exclude<DeletionResult["status"], "deleted">,
  true
> = {
  failed: true,
  unknown: true,
  notOffered: true,
  otherPerson: true,
  changed: true,
  none: true,
}
const isIn = (words: object, word: unknown) =>
  typeof word === "string" && Object.hasOwn(words, word)

/**
 * What our web server said of a deletion. Something in between, such as a proxy,
 * can answer with a page of its own: that throws, as a lost answer does.
 */
export function readDeletionResult(answer: unknown): DeletionResult {
  const { status, apple } = Object(answer) as Record<string, unknown>
  if (status === "deleted" ? isIn(APPLE, apple) : isIn(NOT_DELETED, status))
    return answer as DeletionResult
  throw new Error("No clear answer")
}
