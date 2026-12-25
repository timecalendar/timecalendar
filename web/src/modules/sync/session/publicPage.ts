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
  const found = await findKept()
  if (found?.kept.person === person) {
    const { kept } = found
    const news: DeletionNews = { signIn, database: kept.database, lost: 0 }
    // Before they find the account gone.
    tellDeletion(news)
    const { ending, unsent } = (await endKept(kept))!
    tellDeletion({ ...news, lost: unsent })
    await finish(kept, ending)
  }
  await wakePages()
}
