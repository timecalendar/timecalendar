import { Platform } from "react-native"

import { readApplicationInfo, readUpdateInfo } from "@/features/about/data"

export const CLIENT_HEADER = "TimeCalendar-Client"

/**
 * Names this app to the server, for example
 * `TimeCalendar/4.0.0 (ios; build=57; channel=production)`. A value the phone
 * does not give is left out, or `unknown` for the version: the server accepts both.
 */
export function readClientHeader(): string {
  const app = readApplicationInfo()
  const { channel } = readUpdateInfo()

  const parts: string[] = [Platform.OS]
  if ("build" in app) parts.push(`build=${app.build}`)
  if (channel.kind === "named") parts.push(`channel=${channel.name}`)

  const version = "version" in app ? app.version : "unknown"
  return `TimeCalendar/${version} (${parts.join("; ")})`
}
