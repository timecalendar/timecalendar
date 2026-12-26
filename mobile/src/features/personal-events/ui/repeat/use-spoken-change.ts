import { useState } from "react"

import { useErrorAnnouncement } from "@/hooks/use-error-announcement"

/** Says a text when it changes, also when it comes back to the first one. */
export function useSpokenChange(
  text: string | undefined,
  options?: { native?: boolean },
) {
  const [last, setLast] = useState({ text, isNew: false })
  if (last.text !== text) setLast({ text, isNew: true })
  useErrorAnnouncement(last.isNew ? last.text : undefined, options)
}
