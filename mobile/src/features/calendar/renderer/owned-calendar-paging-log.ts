import { isDevVariant } from "@/config/variant"

// Development and perf builds only: the `mobile/perf/` harness reads these
// lines from logcat to time page crossings and count page mounts.
const enabled = isDevVariant()
let pageMounts = 0

export const pagingLog = {
  now: (): number => (enabled ? performance.now() : 0),
  /** Retired render counter, kept as a no-op for existing call sites. */
  render(_kind: "column" | "slot"): void {},
  /** Retired presentation timer, kept as a no-op for existing call sites. */
  present(_elapsedMs: number): void {},
  settle(index: number): void {
    if (enabled) console.log(`CALENDAR_PAGING settle page=${index}`)
  },
  mount(pageKey: string): void {
    if (!enabled) return
    pageMounts += 1
    console.log(`CALENDAR_PAGING mount page=${pageKey} total=${pageMounts}`)
  },
}
