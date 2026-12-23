// A few schools put every group of a class in its title. The title is kept
// whole, because the shared rules compare whole titles, and cut on screen.

/**
 * Longest title kept, far above any real one. A subject stores its title and
 * uses it as its key, and must stay well under the 64 kB of one record.
 */
export const MAX_TITLE_LENGTH = 2000

const MAX_DISPLAYED_TITLE_LENGTH = 300

/**
 * A title as the screens show it. Until titles were kept whole, this was also
 * the form they were saved in: changing it would lose the subjects of then.
 */
export const cutTitle = (rawTitle: string) => {
  const title = rawTitle.trim()
  return title.length > MAX_DISPLAYED_TITLE_LENGTH
    ? `${title.slice(0, MAX_DISPLAYED_TITLE_LENGTH - 1)}…`
    : title
}
