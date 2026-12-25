type Calendar = { calendar: { token: string }; events: unknown[] }

/**
 * What `POST /v1/calendars/sync` answers: these calendars, `missing` for the tokens the
 * server no longer has, and `unsaved` for those whose classes it never saved.
 */
export const refreshAnswer = <T extends Calendar>(
  calendars: readonly T[],
  {
    missing = [],
    unsaved = [],
  }: { missing?: readonly string[]; unsaved?: readonly string[] } = {},
) => ({
  calendars: [...calendars],
  statuses: [
    ...calendars.map(({ calendar }) => ({
      token: calendar.token,
      status: "found",
    })),
    ...unsaved.map((token) => ({ token, status: "found" })),
    ...missing.map((token) => ({ token, status: "not_found" })),
  ],
})
