import { zoneOffsetMinutes } from "@/features/calendar/data/day-key"

const runtimeSupport = new Map<string, boolean>()

export function isTimezoneRuntimeSupported(identifier: string): boolean {
  const cached = runtimeSupport.get(identifier)
  if (cached !== undefined) return cached
  let supported = false
  try {
    new Intl.DateTimeFormat("en", { timeZone: identifier }).format(0)
    supported = true
  } catch {
    supported = false
  }
  runtimeSupport.set(identifier, supported)
  return supported
}

export function clearTimezoneRuntimeSupportCache(): void {
  runtimeSupport.clear()
}

export function formatTimezoneOffset(
  identifier: string,
  instant: Date,
): string | undefined {
  if (!isTimezoneRuntimeSupported(identifier)) return undefined
  const offsetMinutes = zoneOffsetMinutes(instant, identifier)
  const sign = offsetMinutes < 0 ? "−" : "+"
  const absolute = Math.abs(offsetMinutes)
  return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`
}
