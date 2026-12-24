/**
 * What a sign-in remembers from one page to the next, in this tab only. Every
 * page works without it: a browser may refuse the storage.
 */
type TabMemory = {
  /** The address the student typed, to fill the next page with it. */
  email: string
  /** Set while the student is sent to the mailbox, until the next sign-in. */
  waitingForEmail: string
  /** Something the student just asked on the page that reloads itself. */
  asked: string
  /** Where the app waits for the answer. */
  returnAddress: string
}

const keyOf = (name: keyof TabMemory) => `timecalendar-${name}`

export const remember = (name: keyof TabMemory, value: string) => {
  try {
    sessionStorage.setItem(keyOf(name), value)
  } catch {
    // Without storage the student types the address once more.
  }
}

export const recall = (name: keyof TabMemory) => {
  try {
    return sessionStorage.getItem(keyOf(name)) ?? undefined
  } catch {
    return undefined
  }
}

export const forget = (name: keyof TabMemory) => {
  try {
    sessionStorage.removeItem(keyOf(name))
  } catch {
    // Nothing was stored either.
  }
}
