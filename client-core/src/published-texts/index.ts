/**
 * The day the texts about the account become public, written "2027-01-31".
 * Empty: the website and the store files say what is true today, without an
 * account. The privacy policy shows this day as its last update.
 *
 * They are public as soon as the day is written, whatever the day: write today,
 * or a day that is over. The tests refuse another day, and the website is not
 * built while they do.
 *
 * One value for the website, the store files and the privacy manifest of the
 * iPhone app. What to check before setting it:
 * docs/projects/cloud-sync/published-texts.md
 */
export const ACCOUNT_TEXTS_DATE: string = ""

/**
 * Whether the texts about the account are public. A value that is not a real
 * day, such as "soon" or "2027-02-31", publishes nothing.
 */
export const accountTextsArePublic = (date: string = ACCOUNT_TEXTS_DATE) => {
  const time = Date.parse(`${date}T00:00:00.000Z`)
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date
  )
}
