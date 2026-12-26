/**
 * "2026-10-15" as "jeu. 15 oct. 2026" or "Thu, Oct 15, 2026". Null while it is
 * empty, or while a year is being typed: the browser gives it as 0002, then 0020.
 */
export function writtenDate(
  value: string,
  language: string | undefined,
): string | null {
  const day = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(day.getTime()) || day.getUTCFullYear() < 1000) return null
  return new Intl.DateTimeFormat(
    language?.startsWith("en") ? "en-US" : "fr-FR",
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    },
  ).format(day)
}
