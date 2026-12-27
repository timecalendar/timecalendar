import type { KcContext } from "../KcContext"

/** Keycloak escapes a few signs of its messages for HTML; React does it again. */
export const plainText = (message: string) =>
  new DOMParser().parseFromString(message, "text/html").body.textContent ?? ""

/** A title has no full stop and no colon: Keycloak gives a sentence. */
export const asTitle = (sentence: string) => sentence.replace(/\s*[.:]$/, "")

/** "First sentence. The rest." becomes a title and a body. */
export const splitFirstSentence = (message: string) => {
  const end = /[.?!]\s+(?=\S)/.exec(message)
  return end
    ? {
        title: asTitle(message.slice(0, end.index + 1)),
        body: message.slice(end.index + end[0].length),
      }
    : { title: asTitle(message), body: undefined }
}

export const fieldError = (
  { messagesPerField }: Pick<KcContext, "messagesPerField">,
  ...names: [string, ...string[]]
) =>
  messagesPerField.existsError(...names)
    ? plainText(messagesPerField.getFirstError(...names))
    : undefined
