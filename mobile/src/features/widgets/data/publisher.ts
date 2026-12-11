// Debounced, content-deduplicated delivery of widget snapshots to the native
// module. A sync burst (drop + replace of calendar_events, then checklist and
// calendar reads landing one after the other) produces several equal or
// intermediate snapshots within a few milliseconds; only the last one is sent,
// and only when it would draw something different from the previous send. Each
// send reloads every widget timeline, which iOS budgets.

import { type WidgetSnapshotV1, widgetSnapshotContentKey } from "./snapshot"

export const WIDGET_PUBLISH_DEBOUNCE_MS = 750

export interface WidgetSnapshotSink {
  setSnapshot(json: string): Promise<void>
}

export interface WidgetSnapshotPublisher {
  schedule(snapshot: WidgetSnapshotV1): void
  /** Sends a pending snapshot now (e.g. the app is leaving the foreground). */
  flush(): void
  dispose(): void
}

export function createWidgetSnapshotPublisher(
  sink: WidgetSnapshotSink,
  {
    delayMs = WIDGET_PUBLISH_DEBOUNCE_MS,
    onError = () => undefined,
  }: { delayMs?: number; onError?: (error: unknown) => void } = {},
): WidgetSnapshotPublisher {
  let pending: WidgetSnapshotV1 | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastKey: string | undefined

  const send = () => {
    timer = undefined
    const snapshot = pending
    pending = undefined
    if (snapshot === undefined) return
    const key = widgetSnapshotContentKey(snapshot)
    if (key === lastKey) return
    lastKey = key
    sink.setSnapshot(JSON.stringify(snapshot)).catch((error: unknown) => {
      // Let the next equal snapshot retry instead of being deduplicated away.
      if (lastKey === key) lastKey = undefined
      onError(error)
    })
  }

  return {
    schedule(snapshot) {
      pending = snapshot
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(send, delayMs)
    },
    flush() {
      if (timer !== undefined) clearTimeout(timer)
      send()
    },
    dispose() {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      pending = undefined
    },
  }
}
