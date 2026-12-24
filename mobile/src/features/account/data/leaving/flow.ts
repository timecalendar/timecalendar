import { useSyncExternalStore } from "react"

/** The step a sheet shows. It lives outside the sheet: closing it stops no work. */
export type Flow<State> = {
  readonly getState: () => State
  readonly subscribe: (listener: () => void) => () => void
  readonly show: (next: State) => void
}

export function createFlow<State>(initial: State): Flow<State> {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    show: (next) => {
      state = next
      for (const listener of listeners) listener()
    },
  }
}

export const useFlowState = <State>(
  flow: Pick<Flow<State>, "getState" | "subscribe">,
): State => useSyncExternalStore(flow.subscribe, flow.getState)
