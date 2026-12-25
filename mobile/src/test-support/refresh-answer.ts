type Calendar = { calendar: { token: string }; events: unknown[] }

/**
 * What `POST /v1/calendars/sync` answers: these calendars, `missing` for the tokens the
 * server no longer has, and `unsaved` for those whose classes it never saved. `problems`
 * says why some no longer get new classes, by token.
 */
export const refreshAnswer = <T extends Calendar>(
  calendars: readonly T[],
  {
    missing = [],
    unsaved = [],
    problems = {},
  }: {
    missing?: readonly string[]
    unsaved?: readonly string[]
    problems?: Record<string, unknown>
  } = {},
) => ({
  calendars: [...calendars],
  statuses: [
    ...calendars.map(({ calendar }) => ({
      token: calendar.token,
      status: "found",
      ...(problems[calendar.token] !== undefined && {
        problem: problems[calendar.token],
      }),
    })),
    ...unsaved.map((token) => ({ token, status: "found" })),
    ...missing.map((token) => ({ token, status: "not_found" })),
  ],
})
