import { locks } from "node:worker_threads"

/** jsdom has no Web Locks. Node has the same ones, for the whole test file. */
export const installBrowserLocks = () =>
  Object.defineProperty(navigator, "locks", {
    value: locks,
    configurable: true,
  })
