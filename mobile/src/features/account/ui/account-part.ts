import type { SyncState, SyncStatus } from "@timecalendar/client-core/sync"
import type { ComponentType } from "react"

type StateIn<S extends SyncStatus> = Extract<SyncState, { status: S }>

/** One block of the account screen. It may render nothing. */
export type AccountPart = {
  readonly id: string
  readonly states: readonly SyncStatus[]
  readonly Component: ComponentType<{ state: SyncState }>
}

/** The component gets the state, already narrowed to the states given here. */
export function accountPart<S extends SyncStatus>(
  id: string,
  states: readonly S[],
  Component: ComponentType<{ state: StateIn<S> }>,
): AccountPart {
  return {
    id,
    states,
    // The screen renders a part in its own states only.
    Component: Component as AccountPart["Component"],
  }
}

/** Every state that carries `SyncDetails`. */
export const SIGNED_IN = [
  "upToDate",
  "waiting",
  "offline",
  "paused",
  "sessionEnded",
  "updateRequired",
  "notStarted",
  "itemsRefused",
] as const satisfies readonly SyncStatus[]
