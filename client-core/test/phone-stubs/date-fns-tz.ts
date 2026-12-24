/** The offset of `zone`, as "+01:00": the only format the phone's rules ask. */
export function formatInTimeZone(date: Date, zone: string, format: string) {
  if (format !== "xxx") throw new Error(`Unknown format ${format}`)
  const name = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    timeZoneName: "longOffset",
  })
    .formatToParts(date)
    .find(({ type }) => type === "timeZoneName")!.value
  return name === "GMT" ? "+00:00" : name.slice("GMT".length)
}
