// Files the workspace hands to the browser: `.ics` exports, named after the
// calendar or the course with a plain ASCII slug every file system accepts.

const MAX_SLUG_LENGTH = 60

/**
 * `"L3 Informatique · Démo"` → `"l3-informatique-demo.ics"`: accents folded,
 * anything but ASCII letters and digits collapsed to single dashes.
 */
export function slugifyFilename(
  name: string,
  extension = "ics",
  fallback = "calendrier",
): string {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "")
  return `${slug || fallback}.${extension}`
}

/** Downloads `content` as a file, without navigating away. */
export function downloadFile(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.rel = "noopener"
  link.style.display = "none"
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Some browsers read the blob after the click handler returns.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Downloads an iCalendar document. */
export const downloadIcs = (filename: string, content: string) =>
  downloadFile(filename, content, "text/calendar;charset=utf-8")
