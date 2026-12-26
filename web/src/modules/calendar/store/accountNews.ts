// What opens an event asks the account of the page for its news, and knows
// nothing of that account. This file imports nothing, so the timetable does not load the
// code of the account.

const listeners = new Set<() => void>()

/**
 * An event opens: another device can have changed it since. Nobody waits for the answer,
 * and nothing is asked without an account.
 */
export const askForNews = () => {
  for (const ask of listeners) ask()
}

/** Returns what stops it. */
export const onNewsAsked = (ask: () => void) => {
  listeners.add(ask)
  return () => {
    listeners.delete(ask)
  }
}
