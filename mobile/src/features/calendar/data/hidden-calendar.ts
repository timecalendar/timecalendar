// The three tabs stay mounted, so a change of the timetable also made the hidden Calendar
// read and draw, in the same task as the screen of the student. A hidden Calendar only
// notes the change. It reads when it is shown, or here once nobody touches the phone.

/** Longer than any animation that a touch starts. */
export const QUIET_MS = 2_000

/** One for each Calendar that waits: a notification opens a second one over the first. */
const waiting = new Map<object, () => void>()
let timer: ReturnType<typeof setTimeout> | undefined

function startTimer(): void {
  clearTimeout(timer)
  timer = setTimeout(workNow, QUIET_MS)
}

function workNow(): void {
  timer = undefined
  const failures: unknown[] = []
  for (const [owner, work] of [...waiting]) {
    // One of those before may have made this one leave.
    if (!waiting.delete(owner)) continue
    try {
      work()
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) throw failures[0]
}

export interface HiddenWork {
  wait: (work: () => void) => void
  cancel: () => void
}

/**
 * The work that one Calendar puts off until a quiet moment, which all of them share.
 * Several changes make one work: only a touch moves it, so it comes even when changes
 * never stop.
 */
export function createHiddenWork(): HiddenWork {
  const owner = {}
  return {
    wait(work) {
      waiting.set(owner, work)
      if (timer === undefined) startTimer()
    },
    cancel() {
      waiting.delete(owner)
      if (waiting.size > 0) return
      clearTimeout(timer)
      timer = undefined
    },
  }
}

const noteTouch = (): void => {
  if (timer !== undefined) startTimer()
}

/**
 * For the root view of the app. A list that scrolls takes the finger and says only that
 * the touch was cancelled: the wait then counts from there.
 */
export const touchesOfApp = {
  onTouchStart: noteTouch,
  onTouchMove: noteTouch,
  onTouchEnd: noteTouch,
  onTouchCancel: noteTouch,
}
