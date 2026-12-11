import * as Updates from "expo-updates"

export interface UpdateSnapshot {
  isEnabled: boolean
  isEmbeddedLaunch: boolean
  updateId: string | null
  channel: string | null
  runtimeVersion: string | null
  createdAt: Date | null
}

export interface UpdateInfo {
  update:
    | { kind: "embedded" }
    | { kind: "ota"; id: string; createdAt: Date | null }
  channel:
    | { kind: "off" }
    | { kind: "named"; name: string }
    | { kind: "unknown" }
  runtimeVersion: { kind: "known"; value: string } | { kind: "unknown" }
}

function normalize(value: string | null | undefined): string | null {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

function normalizeDate(value: Date | null | undefined): Date | null {
  if (!(value instanceof Date)) return null
  return Number.isFinite(value.getTime()) ? value : null
}

export function deriveUpdateInfo(snapshot: UpdateSnapshot): UpdateInfo {
  const updateId = normalize(snapshot.updateId)
  const channelName = normalize(snapshot.channel)
  const runtime = normalize(snapshot.runtimeVersion)
  const embedded =
    !snapshot.isEnabled || snapshot.isEmbeddedLaunch || updateId === null

  return {
    update: embedded
      ? { kind: "embedded" }
      : {
          kind: "ota",
          id: updateId,
          createdAt: normalizeDate(snapshot.createdAt),
        },
    channel: !snapshot.isEnabled
      ? { kind: "off" }
      : channelName !== null
        ? { kind: "named", name: channelName }
        : { kind: "unknown" },
    runtimeVersion:
      runtime !== null
        ? { kind: "known", value: runtime }
        : { kind: "unknown" },
  }
}

export function readUpdateInfo(): UpdateInfo {
  return deriveUpdateInfo({
    isEnabled: Updates.isEnabled,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    updateId: Updates.updateId,
    channel: Updates.channel,
    runtimeVersion: Updates.runtimeVersion,
    createdAt: Updates.createdAt,
  })
}
