// The three tabs stay mounted, so a change of the timetable also made the hidden Calendar
// read and draw, in the same task as the screen of the student. A hidden Calendar only
// notes the change. It reads when it is shown, or here once nobody touches the phone.

/** Longer than any animation that a touch starts. */
export const QUIET_MS = 2_000

let work: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function startTimer(): void {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const due = work
    cancelHiddenWork()
    due?.()
  }, QUIET_MS)
}

/**
 * Does `next` in a quiet moment. Several changes make one work: only a touch moves it, so
 * it comes even when changes never stop.
 */
export function waitForQuiet(next: () => void): void {
  if (work === undefined) startTimer()
  work = next
}

export function cancelHiddenWork(): void {
  clearTimeout(timer)
  timer = undefined
  work = undefined
}

const noteTouch = (): void => {
  if (work !== undefined) startTimer()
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
