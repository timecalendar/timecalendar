// The pages that keep an account in memory. Nothing of it may be written in the
// browser, so each one holds a lock whose name says whose it is. Taking the lock
// away ends the page, also one that sleeps: it finds out when it wakes.

const PREFIX = "tc-web-memory"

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

type Which = (page: Pick<Page, "person" | "id">) => boolean

export const hasPages = async (which: Which) => (await readPages()).some(which)

export async function endPages(which: Which) {
  for (const { name } of (await readPages()).filter(which))
    await navigator.locks.request(name, { steal: true }, () => {})
}

export type MemoryPage = {
  id: string
  /** False for good once another page ended this one. */
  isHeld: () => Promise<boolean>
  close: () => void
}

/** Makes this page known. `onEnded` is called when another page ends it. */
export async function openMemoryPage(
  person: string,
  onEnded: () => void,
): Promise<MemoryPage> {
  const id = crypto.randomUUID()
  const name = PREFIX + JSON.stringify([person, id])
  const close = await new Promise<() => void>((resolve, reject) => {
    navigator.locks
      .request(name, () => new Promise<void>((release) => resolve(release)))
      .catch((error: unknown) => {
        reject(new Error("No lock", { cause: error }))
        onEnded()
      })
  })
  return {
    id,
    isHeld: () => hasPages((page) => page.id === id),
    close,
  }
}
