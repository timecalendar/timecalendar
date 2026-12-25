import { useRef, useState } from "react"
import { useIsGone } from "./useIsGone"

const canRead = () =>
  typeof navigator !== "undefined" &&
  typeof (navigator.clipboard as Clipboard | undefined)?.readText === "function"

export type ClipboardText = ReturnType<typeof useClipboardText>

/**
 * Reads the clipboard once. The browser can ask the student first, for as long
 * as they like: an answer that comes after they typed or left is dropped.
 */
export function useClipboardText() {
  const [reading, setReading] = useState(false)
  const current = useRef(0)
  const isGone = useIsGone()

  const forget = () => {
    current.current += 1
    setReading(false)
  }

  const read = (onText: (text: string) => void, onRefused: () => void) => {
    const request = ++current.current
    const ifCurrent = (answer: () => void) => () => {
      if (request !== current.current) return
      setReading(false)
      if (!isGone.current) answer()
    }
    setReading(true)
    navigator.clipboard
      .readText()
      .then((text) => ifCurrent(() => onText(text))(), ifCurrent(onRefused))
  }

  return { canRead: canRead(), reading, read, forget }
}
