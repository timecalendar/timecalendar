// Imports nothing: the screens that ask are also imported by what the runtime needs.
let runner: { check: () => void; askForNews: () => void } | null = null

/** Pull to refresh asks the account too. Does nothing on a phone without one. */
export function checkAccount(): void {
  runner?.check()
}

/**
 * An event opens: another device can have changed it since. Nobody waits for the answer.
 * Unlike a pull, it asks nothing while the phone waits after a failure.
 */
export function askForNews(): void {
  runner?.askForNews()
}

export function setAccountRunner(next: typeof runner): void {
  runner = next
}
