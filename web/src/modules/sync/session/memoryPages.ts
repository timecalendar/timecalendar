// The pages that keep an account in memory. Nothing of it may be written in the
// browser, so each one holds a lock whose name says whose it is. Taking the lock
// away asks the page to look again who is signed in, also one that sleeps: it
// does when it wakes. A page that is still right takes its lock again.

const PREFIX = "tc-web-memory"
/** Firefox can wake a page before it sees there that a cookie was removed. */
const LATE_COOKIE_MS = 1000

type Page = { name: string; person: string; id: string }

async function readPages(): Promise<Page[]> {
  const { held = [] } = await navigator.locks.query()
  return held.flatMap(({ name = "" }) => {
    if (!name.startsWith(PREFIX)) return []
    const [person, id] = JSON.parse(name.slice(PREFIX.length)) as [
      string,
      string,
    ]
    return [{ name, person, id }]
  })
}

/** Whether there is another page than `id` for this person. */
export const hasOtherPages = async (person: string, id: string) =>
  (await readPages()).some((page) => page.person === person && page.id !== id)

/** Every page but `id` looks again who is signed in. */
export async function wakePages(id?: string) {
  for (const { name } of (await readPages()).filter((page) => page.id !== id))
    await navigator.locks.request(name, { steal: true }, () => {})
}

export type MemoryPage = { id: string; close: () => void }

/**
 * Makes this page known. `check` is called when another page takes its lock: it
 * resolves to whether this page still shows its account. Rejects without locks.
 */
export async function openMemoryPage(
  person: string,
  check: () => Promise<boolean>,
): Promise<MemoryPage> {
  const id = crypto.randomUUID()
  const name = PREFIX + JSON.stringify([person, id])
  let isClosed = false
  let release = () => {}
  const hold = (): Promise<void> =>
    new Promise((resolve, reject) => {
      let isHeld = false
      navigator.locks
        .request(name, () => {
          isHeld = true
          resolve()
          return new Promise<void>((end) => {
            release = end
            if (isClosed) end()
          })
        })
        .catch(async (error: unknown) => {
          if (!isHeld) return reject(new Error("No lock", { cause: error }))
          if (isClosed || !(await check())) return
          await hold().catch(() => undefined)
          // Nobody could wake this page while it had no lock.
          if (isClosed || !(await check())) return
          setTimeout(() => {
            if (!isClosed) void check()
          }, LATE_COOKIE_MS)
        })
    })
  await hold()
  return {
    id,
    close: () => {
      isClosed = true
      release()
    },
  }
}
