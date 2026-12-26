// The limits of an account. The device checks them first and the server enforces
// them: a server test compares its own table with this one. A screen may accept
// less, never more. A text is refused when it is too long, never cut.

const KB = 1024
const MB = 1024 * KB

/** What a student types on one line. */
const SHORT_TEXT = 500
/** Notes and descriptions. */
const LONG_TEXT = 10_000
/** What the school writes: real titles reach 1,258 characters. */
const SCHOOL_TEXT = 2000

export const ACCOUNT_LIMITS = {
  /** Calendars of one account. */
  calendars: 30,
  /** Live records of one account, then with its deletion markers. */
  liveRecords: 10_000,
  allRecords: 50_000,
  /** Stored text of one account. */
  accountBytes: 20 * MB,
  /** The fields of one record, as JSON in UTF-8. */
  recordBytes: 64 * KB,
  /** One request, and one page of an answer. */
  messageBytes: MB,
  requestsPerMinute: 60,
  /** Tokens in one request to `/v1/account/calendar-matches`. */
  calendarMatches: 100,
  /** The ids of `replaces` that the server reads: the last ones. No refusal. */
  replaces: 500,
  /** The ids of `tasks` that the server reads: the first ones. No refusal. */
  shownTasks: 500,
  /** The id of a record, in UTF-8 bytes. The shortest has one. */
  recordIdBytes: 512,
  /**
   * The longest text of each field, in code points once cleaned. The texts of a
   * class copy, inside `class` and `owner`, are those of the school.
   */
  texts: {
    calendar: { name: SHORT_TEXT },
    subject: {
      rawTitle: SCHOOL_TEXT,
      title: SHORT_TEXT,
      emoji: 32,
      note: LONG_TEXT,
    },
    personalEvent: {
      title: SHORT_TEXT,
      location: SHORT_TEXT,
      description: LONG_TEXT,
    },
    task: { text: 2000, position: 128 },
    classCopy: {
      title: SCHOOL_TEXT,
      titleKey: SCHOOL_TEXT,
      location: SCHOOL_TEXT,
    },
  },
} as const
