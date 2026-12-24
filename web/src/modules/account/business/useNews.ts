import { useEffect, useRef } from "react"

/**
 * For the texts that change after a button, `answers` times until now. They take
 * the focus: a second press of the same key must not confirm the new number.
 */
export function useNews(answers: number) {
  const news = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (answers > 0) news.current?.focus()
  }, [answers])
  return news
}
