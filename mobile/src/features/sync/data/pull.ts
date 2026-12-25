// Imports nothing: the screens that pull to refresh are also imported by what the
// runtime needs.
let check: (() => void) | null = null

/** Pull to refresh asks the account too. Does nothing on a phone without one. */
export function checkAccount(): void {
  check?.()
}

export function setAccountCheck(next: (() => void) | null): void {
  check = next
}
