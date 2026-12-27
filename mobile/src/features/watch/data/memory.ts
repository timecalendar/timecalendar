import { getString, remove, setString, STORAGE_KEYS } from "@/storage"

import { WATCH_DOCUMENT_VERSION, type WatchDocumentV1 } from "./document"

/** The last document given to the watch, and how many days it was made for. */
export interface LastSent {
  days: number
  document: WatchDocumentV1
}

/** Undefined after an erase, a failure, or for a text of another version. */
export function readLastSent(): LastSent | undefined {
  try {
    const text = getString(STORAGE_KEYS.watchLastSent)
    const last = text === undefined ? undefined : (JSON.parse(text) as LastSent)
    return last?.document.version === WATCH_DOCUMENT_VERSION ? last : undefined
  } catch {
    return undefined
  }
}

/** `json` is the document, already written: it can be long. */
export const saveLastSent = (days: number, json: string): void =>
  setString(STORAGE_KEYS.watchLastSent, `{"days":${days},"document":${json}}`)

export const forgetLastSent = (): void => remove(STORAGE_KEYS.watchLastSent)

/** 0 before the first one. */
export function readLastRevision(): number {
  const revision = Number(getString(STORAGE_KEYS.watchLastRevision))
  return Number.isSafeInteger(revision) ? revision : 0
}

/**
 * The revision of the next document: later than the clock, than every one before it and than
 * the one that the watch holds. It is saved before it is used, also while the data of the
 * phone is erased: two documents never have the same one.
 */
export function takeRevision(keptRevision: number | null): number {
  const revision = Math.max(
    Date.now(),
    readLastRevision() + 1,
    (keptRevision ?? 0) + 1,
  )
  setString(STORAGE_KEYS.watchLastRevision, String(revision))
  return revision
}
