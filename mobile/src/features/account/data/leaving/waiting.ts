/** What a sheet tells the work it started, about the student. */
export type SheetExits = {
  /** The student cancelled or closed the sheet. Nothing starts any more. */
  readonly stop: () => void
  /** A swipe pulls the sheet down, and may still let it go. */
  readonly hold: () => void
  readonly release: () => void
}

export type Waiting = SheetExits & {
  readonly isStopped: () => boolean
  /**
   * Before something is waited for. Returns the question to ask once the answer is
   * here: does the student still want it? It has an answer when the swipe has ended.
   */
  readonly begin: () => () => Promise<boolean>
}

/**
 * A closed sheet slides away for a moment and is still mounted: an answer that comes
 * then must start nothing. So the closing itself stops the work, not the unmount.
 */
export function createWaiting(): Waiting {
  let turn = 0
  let isStopped = false
  let held: { until: Promise<void>; end: () => void } | null = null

  const release = () => {
    held?.end()
    held = null
  }

  return {
    isStopped: () => isStopped,
    begin: () => {
      turn += 1
      const own = turn
      const isStillWanted = async (): Promise<boolean> => {
        if (!held) return own === turn && !isStopped
        await held.until
        return isStillWanted()
      }
      return isStillWanted
    },
    stop: () => {
      isStopped = true
      release()
    },
    hold: () => {
      if (held) return
      let end: () => void = () => undefined
      const until = new Promise<void>((resolve) => {
        end = resolve
      })
      held = { until, end }
    },
    release,
  }
}
