/** What the server answers to a refresh: the calendars it has, and the others. */
export const refreshAnswer = <T extends { calendar: { token: string } }>(
  calendars: readonly T[],
  missing: readonly string[] = [],
) => ({
  calendars,
  statuses: [
    ...calendars.map(({ calendar }) => ({
      token: calendar.token,
      status: "found",
    })),
    ...missing.map((token) => ({ token, status: "not_found" })),
  ],
})
