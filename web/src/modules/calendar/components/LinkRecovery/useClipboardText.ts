import { useEffect, useRef, useState } from "react"

const canRead = () =>
  typeof navigator !== "undefined" &&
  typeof (navigator.clipboard as Clipboard | undefined)?.readText === "function"

/**
 * Reads the clipboard once. The browser can ask the student first, for as long
 * as they like: an answer that comes after they typed or left is dropped.
 */
export function useClipboardText() {
  const [reading, setReading] = useState(false)
  const current = useRef(0)
  useEffect(
    () => () => {
      current.current += 1
    },
    [],
  )

  const forget = () => {
    current.current += 1
    setReading(false)
  }

  const read = (onText: (text: string) => void, onRefused: () => void) => {
    const request = ++current.current
    const ifCurrent = (answer: () => void) => () => {
      if (request !== current.current) return
      setReading(false)
      answer()
    }
    setReading(true)
    navigator.clipboard
      .readText()
      .then((text) => ifCurrent(() => onText(text))(), ifCurrent(onRefused))
  }

  return { canRead: canRead(), reading, read, forget }
}
