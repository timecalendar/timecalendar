import { isPerfVariant } from "@/config/variant"

// Perf builds (`APP_VARIANT=perf`) only: the `mobile/perf/` harness reads these
// lines from logcat to count page settlements and page mounts. Development,
// preview and production builds never emit them.
const enabled = isPerfVariant()
let pageMounts = 0

export const pagingLog = {
  settle(index: number): void {
    if (enabled) console.log(`CALENDAR_PAGING settle page=${index}`)
  },
  mount(pageKey: string): void {
    if (!enabled) return
    pageMounts += 1
    console.log(`CALENDAR_PAGING mount page=${pageKey} total=${pageMounts}`)
  },
}
