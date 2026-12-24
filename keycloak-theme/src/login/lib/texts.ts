import type { KcContext } from "../KcContext"

/** Keycloak escapes a few signs of its messages for HTML; React does it again. */
export const plainText = (message: string) =>
  new DOMParser().parseFromString(message, "text/html").body.textContent ?? ""

/** "First sentence. The rest." becomes a title and a body. */
export const splitFirstSentence = (message: string) => {
  const end = /[.?!]\s+(?=\S)/.exec(message)
  return end
    ? {
        title: message.slice(0, end.index + 1),
        body: message.slice(end.index + end[0].length),
      }
    : { title: message, body: undefined }
}

export const fieldError = (
  { messagesPerField }: Pick<KcContext, "messagesPerField">,
  ...names: [string, ...string[]]
) =>
  messagesPerField.existsError(...names)
    ? plainText(messagesPerField.getFirstError(...names))
    : undefined
