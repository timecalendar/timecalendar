import type { KcContext } from "../KcContext"
import { plainText } from "../lib/texts"
import { PageNotice } from "./PageNotice"
import { PageText } from "./PageText"

type ServerMessageProps = { id?: string; kcContext: KcContext }

/**
 * The message of Keycloak above a form. A warning only repeats what the page
 * asks ("You need to choose a password"), so it is left out. Only what went wrong
 * or well has a box.
 */
export const ServerMessage = ({ id, kcContext }: ServerMessageProps) => {
  const { message } = kcContext
  if (!message || message.type === "warning") return null
  if (message.type === "info")
    return <PageText>{plainText(message.summary)}</PageText>
  return (
    <PageNotice id={id} type={message.type}>
      {plainText(message.summary)}
    </PageNotice>
  )
}
