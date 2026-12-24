import { accountPart } from "@/features/account/ui/account-part"

// T30. Why sync stopped, since when, and what happens to the edits. [Sign out],
// beside [Sign in again] in screens.md, is the part of T29 below.
function SyncStopped() {
  return null
}

const STOPPED = [
  "sessionEnded",
  "updateRequired",
  "notStarted",
  "offline",
  "paused",
  "itemsRefused",
] as const

export const syncStoppedPart = accountPart("syncStopped", STOPPED, SyncStopped)
