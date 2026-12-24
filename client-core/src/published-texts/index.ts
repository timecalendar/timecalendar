/**
 * The day the texts about the account become public, written "2027-01-31".
 * Empty: the website and the store files say what is true today, without an
 * account. The privacy policy shows this day as its last update.
 *
 * One value for the website, the store files and the privacy manifest of the
 * iPhone app. What to check before setting it:
 * docs/projects/cloud-sync/published-texts.md
 */
export const ACCOUNT_TEXTS_DATE: string = ""

/** Whether the texts about the account are public. */
export const accountTextsArePublic = (date: string = ACCOUNT_TEXTS_DATE) =>
  date !== ""
