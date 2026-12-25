import { createContext, Script } from "node:vm"

const nothing = () => {}
const context = createContext({ task: nothing })
const script = new Script("task()")

/**
 * Runs a synchronous task and stops it after this time, even in the middle of a
 * RegExp, which nothing else can stop. Returns whether the task ended.
 */
export const runWithin = (milliseconds: number, task: () => void): boolean => {
  context.task = task
  try {
    script.runInContext(context, { timeout: milliseconds })
    return true
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code === "ERR_SCRIPT_EXECUTION_TIMEOUT") return false
    throw error
  } finally {
    // The context would keep the calendar of a student in memory.
    context.task = nothing
  }
}
