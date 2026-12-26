import type { Case } from "./cases"
import { type Exception, Violation } from "./judge"
import { runScript, type WorldOptions } from "./world"

/** What is wrong with a case, if anything, and the exceptions that it needed. */
export async function runCase(
  { script, check, checkOnServer, breaks, order }: Case,
  options: WorldOptions = {},
): Promise<{ failure: Error | null; used: readonly Exception[] }> {
  const { failure, used, end } = await runScript(script, {
    isWritten: true,
    ...options,
    order: options.order ?? order,
  })
  const names = [...used.keys()].toSorted()
  const onServer = options.createServer ? checkOnServer : undefined
  // A situation that the real server never brings breaks nothing there.
  if (breaks !== null && !onServer) {
    const isBroken = failure instanceof Violation && failure.rule === breaks
    return {
      failure: isBroken
        ? null
        : (failure ?? new Error(`It no longer breaks ${breaks}`)),
      used: names,
    }
  }
  const expect = onServer ?? check
  if (failure || !end || !expect) return { failure, used: names }
  try {
    expect(end)
    return { failure: null, used: names }
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return { failure: error, used: names }
  }
}
