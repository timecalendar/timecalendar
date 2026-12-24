import type { SignInResult } from "@/features/account/data"

/** The others need no word: the page was closed, or the next screen is open. */
export const PROBLEMS = {
  offline: "account.session.problem.offline",
  wrongClock: "account.session.problem.wrongClock",
  unavailable: "account.session.problem.unavailable",
  failed: "account.session.problem.failed",
} as const satisfies Partial<Record<SignInResult, string>>

export const isProblem = (
  result: SignInResult | null,
): result is keyof typeof PROBLEMS => result !== null && result in PROBLEMS
