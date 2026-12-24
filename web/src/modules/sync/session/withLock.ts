/** Without locks two pages would erase or send the same data: no account then. */
export const hasLocks = () => "locks" in navigator

/**
 * Runs `work` while no other page of this browser runs one of this `name`. A
 * page that holds the lock for longer than `patienceMs` is taken to be asleep
 * and loses it: `isMine` then says no in that page, whose work goes on when it
 * wakes.
 */
export async function withLock<R>(
  name: string,
  patienceMs: number,
  work: (isMine: () => boolean) => Promise<R>,
): Promise<R> {
  if (!hasLocks()) throw new Error("This browser has no locks")
  let isMine = true
  let running: Promise<R> | null = null
  const run = () => (running = work(() => isMine))
  const waiting = new AbortController()
  const patience = setTimeout(() => waiting.abort(), patienceMs)
  try {
    await navigator.locks.request(name, { signal: waiting.signal }, () => {
      clearTimeout(patience)
      return run()
    })
  } catch {
    if (!running)
      await navigator.locks
        .request(name, { steal: true }, run)
        .catch(() => undefined)
    // The request also ends when another page takes the lock.
    isMine = false
  }
  // The work itself says how it ended.
  return running ?? run()
}
