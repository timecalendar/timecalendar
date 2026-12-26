import * as Clipboard from "expo-clipboard"
import { useEffect, useRef, useState } from "react"

/**
 * Reads the link that the student copied, only when they press the button. The
 * system can ask them first: an answer that comes after they typed or left is
 * dropped.
 */
export function useClipboardLink() {
  const [reading, setReading] = useState(false)
  const request = useRef<symbol | null>(null)

  useEffect(
    () => () => {
      request.current = null
    },
    [],
  )

  const forget = () => {
    request.current = null
    setReading(false)
  }

  const read = (onText: (text: string) => void, onNothing: () => void) => {
    if (request.current) return
    const mine = Symbol("read")
    request.current = mine
    setReading(true)
    void Clipboard.getStringAsync()
      .catch(() => "")
      .then((text) => {
        if (request.current !== mine) return
        forget()
        if (text.trim()) onText(text)
        else onNothing()
      })
  }

  return { reading, read, forget }
}
