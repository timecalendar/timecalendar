import { useFocusEffect } from "expo-router"
import { useEffect, useState } from "react"

/** A question to the student. The system can still send its answer after it ended. */
export interface ScreenQuestion {
  isOpen: () => boolean
  /** The student answered. */
  close: () => void
}

/** There is one question at a time: a new one ends the one before. */
function createQuestions() {
  let current: { onEnd: (() => void) | undefined } | null = null
  const end = () => {
    const ended = current
    current = null
    ended?.onEnd?.()
  }
  return {
    end,
    endOnLeave: () => end,
    begin: (onEnd?: () => void): ScreenQuestion => {
      end()
      const question = { onEnd }
      current = question
      const isOpen = () => current === question
      return {
        isOpen,
        close: () => {
          if (isOpen()) current = null
        },
      }
    },
  }
}

/**
 * A question ends with its screen: when another one comes over it, when it closes, or when
 * what it shows is away. An answer that comes later must do nothing, so ask `isOpen` before
 * any write and any navigation. An alert of iPhone can close without a word: the next
 * question ends the one that it asked.
 */
export function useScreenQuestion({
  isAway = false,
}: {
  isAway?: boolean | undefined
} = {}): (onEnd?: () => void) => ScreenQuestion {
  const [questions] = useState(createQuestions)
  useFocusEffect(questions.endOnLeave)
  useEffect(() => {
    if (isAway) questions.end()
  }, [questions, isAway])
  return questions.begin
}
