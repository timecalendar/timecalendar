/** Without locks two pages would send the same data: no account then. */
export const hasLocks = () => "locks" in navigator

/**
 * Runs `work` while no other page of this browser runs one of this `name`. A
 * page that holds the lock for longer than `patienceMs` is taken to be asleep
 * and loses it: `isMine` then says no in that page, whose work goes on when it
 * wakes. Rejects, and runs nothing, when the browser gives no lock.
 */
export async function withLock<R>(
  name: string,
  patienceMs: number,
  work: (isMine: () => boolean) => Promise<R>,
): Promise<R> {
  let isMine = true
  let running: Promise<R> | null = null
  const run = () => (running = work(() => isMine))
  const waiting = new AbortController()
  const patience = setTimeout(() => waiting.abort(), patienceMs)
  const lose = (error: unknown) => {
    // The request also ends when another page takes the lock from this one.
    isMine = false
    if (!running) throw error
  }
  await navigator.locks
    .request(name, { signal: waiting.signal }, () => {
      clearTimeout(patience)
      return run()
    })
    .catch(lose)
    .catch(() => {
      isMine = true
      return navigator.locks.request(name, { steal: true }, run).catch(lose)
    })
    .finally(() => clearTimeout(patience))
  // The work itself says how it ended.
  return running!
}
