import {
  canSendAtOnce,
  isSameLink,
} from "@timecalendar/client-core/import-recovery"
import { useRef, useState } from "react"

import type { ButtonIcon, TextFieldRef } from "@/design"

import { useRecoveryTexts } from "./repair/use-recovery-texts"
import { useClipboardLink } from "./use-clipboard-link"

const PASTE_ICON: ButtonIcon = {
  ios: "doc.on.clipboard",
  android: "content_paste",
}

/**
 * The field for a link, and its one button. While the field is empty the button
 * pastes: the student comes with the link in the clipboard, so that starts the
 * import too.
 */
export function useLinkField({
  failedLink = "",
  onSubmit,
}: {
  /** The link that has just failed: the same one is not sent again. */
  failedLink?: string
  onSubmit: (link: string) => void
}) {
  const texts = useRecoveryTexts()
  const clipboard = useClipboardLink()
  const ref = useRef<TextFieldRef>(null)
  const [link, setLink] = useState("")
  const [error, setError] = useState<string | null>(null)
  const isEmpty = !link.trim()

  const submit = (text: string) => {
    const problem = !text.trim()
      ? texts.paste.empty
      : failedLink && isSameLink(text, failedLink)
        ? texts.sameLink
        : null
    setError(problem)
    if (problem === null) onSubmit(text)
  }

  const paste = () =>
    clipboard.read(
      (text) => {
        if (!canSendAtOnce(text)) return setError(texts.paste.notALink)
        setLink(text.trim())
        submit(text)
      },
      () => {
        setError(texts.paste.empty)
        // Refused by the system: the student then pastes in the field.
        ref.current?.focus()
      },
    )

  return {
    ref,
    link,
    error,
    isEmpty,
    clear: () => setLink(""),
    change: (text: string) => {
      clipboard.forget()
      setLink(text)
      setError(null)
    },
    submit: () => submit(link),
    button: {
      label: isEmpty ? texts.paste.button : texts.paste.submit,
      onPress: () => (isEmpty ? paste() : submit(link)),
      busy: clipboard.reading,
      ...(isEmpty ? { icon: PASTE_ICON } : {}),
    },
  }
}
