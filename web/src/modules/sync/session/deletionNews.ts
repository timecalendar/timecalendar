import { reportStoreError } from "../../calendar/store/storeErrors"

// What a page says to the others once our server told it that the account was
// deleted: they find the account gone, and could not say why. Nothing of it is
// written in the browser. A page that misses it says that it is signed out.

export const DELETION_CHANNEL = "tc-web-deleted"

export type DeletionNews = {
  /** The sign-in that ended with the account, if there was one. */
  signIn: string | null
  /** The kept account that ended, once it did. */
  database: string | null
  /** Its edits that were not sent. */
  lost: number
  /** False once the page that says it could not remove all of it. */
  isCleaned?: false
}

/** One for the page: it does not hear what it says itself. */
let channel: BroadcastChannel | null = null
const openChannel = () => (channel ??= new BroadcastChannel(DELETION_CHANNEL))

export function tellDeletion(news: DeletionNews) {
  try {
    openChannel().postMessage(news)
  } catch (error) {
    reportStoreError("tell the deletion", error)
  }
}

/** For as long as the page is open: it can be empty before it hears why. */
export function hearDeletions(onNews: (news: DeletionNews) => void) {
  try {
    openChannel().onmessage = ({ data }: MessageEvent<DeletionNews>) =>
      onNews(data)
  } catch (error) {
    reportStoreError("hear of a deletion", error)
  }
}
