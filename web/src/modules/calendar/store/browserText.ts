// `localStorage` for one small text, when there is one: it is missing on the
// server, and reading it throws when the browser blocks it.

export function readBrowserText(key: string): string | null {
  try {
    return typeof window === "undefined"
      ? null
      : window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeBrowserText(key: string, text: string): void {
  try {
    window.localStorage.setItem(key, text)
  } catch {
    // Blocked or full: the value lasts for this visit.
  }
}
