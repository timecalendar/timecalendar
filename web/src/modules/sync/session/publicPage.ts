import { type DeletionNews, tellDeletion } from "./deletionNews"
import { endKept, findKept, finish } from "./keptAccount"
import { wakePages } from "./memoryPages"

// For a page that shows no calendar, and where a student can leave all the same.

/** Whether this browser still shows the account of `person` once signed out. */
export async function keepsAccountOf(person: string) {
  const found = await findKept()
  return found?.kept.person === person && found.isJoined
}

/**
 * Our server deleted the account of `person`: takes it out of this browser and
 * tells the other pages. Can be called again. Rejects when some can still be here.
 */
export async function removeDeleted(person: string, signIn: string) {
  try {
    const found = await findKept()
    if (found?.kept.person !== person) return
    const { kept } = found
    // While it did not end, the others still show it, and it is still here.
    const { ending, unsent } = (await endKept(kept))!
    const { database } = kept
    const news: DeletionNews = { signIn, database, lost: unsent }
    tellDeletion(news)
    await finish(kept, ending).catch((error: unknown) => {
      tellDeletion({ ...news, isCleaned: false })
      throw error
    })
  } finally {
    await wakePages()
  }
}
