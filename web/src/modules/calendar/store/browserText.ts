// `localStorage` for one small text, when there is one: it is missing on the
// server, and reading it throws when the browser blocks it.

/** The text, null when there is none, or undefined when it cannot be read. */
export function readBrowserText(key: string): string | null | undefined {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return undefined
  }
}

export function writeBrowserText(key: string, text: string): void {
  try {
    window.localStorage.setItem(key, text)
  } catch {
    // Blocked or full: the value lasts for this visit.
  }
}

export function removeBrowserText(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Blocked: there is nothing to remove.
  }
}
