const KB = 1024
const MB = 1024 * KB

const SHORT_TEXT = 500
const LONG_TEXT = 10_000
const SCHOOL_TEXT = 2000

/**
 * What the server enforces. The devices check the same numbers first:
 * `ACCOUNT_LIMITS` of `client-core/src/limits/account.ts`, which explains each
 * one. `sync-limits.test.ts` compares the two.
 */
export const SYNC_LIMITS = {
  calendars: 30,
  liveRecords: 10_000,
  allRecords: 50_000,
  accountBytes: 20 * MB,
  recordBytes: 64 * KB,
  messageBytes: MB,
  requestsPerMinute: 60,
  calendarMatches: 100,
  replaces: 500,
  shownTasks: 500,
  recordIdBytes: 512,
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
}
