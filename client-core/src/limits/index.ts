/** Same limit as the server, for a new calendar and for a rename. */
export const CALENDAR_NAME_MAX_LENGTH = 100

/** Counted in code points once the text is cleaned. */
export const SUBJECT_TITLE_MAX_LENGTH = 80
export const SUBJECT_NOTE_MAX_LENGTH = 500

export { ACCOUNT_LIMITS } from "./account"
export { getStoredLength } from "./text"
