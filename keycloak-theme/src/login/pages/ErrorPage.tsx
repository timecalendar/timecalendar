import { useState } from "react"
import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { returnToAppUrl } from "../lib/returnToApp"
import { recall } from "../lib/tabMemory"
import { plainText, splitFirstSentence } from "../lib/texts"

export const ErrorPage = ({ kcContext, i18n }: PageProps<"error.ftl">) => {
  const { client, message, skipLink, traceId } = kcContext
  const { msgStr } = i18n
  const text = plainText(message.summary)
  // The student opened the link of the email in another tab, which finished the
  // sign-in. This tab reloads, and Keycloak only finds that its cookie is gone.
  const [waited] = useState(() => recall("waitingForEmail") !== undefined)
  const isDoneElsewhere = waited && text === msgStr("cookieNotFoundMessage")
  const { title, body } = isDoneElsewhere
    ? { title: msgStr("tcOtherTabTitle"), body: msgStr("tcOtherTabBody") }
    : splitFirstSentence(text)
  const wayBack =
    returnToAppUrl(window.location.href) ??
    (skipLink ? undefined : client?.baseUrl)

  return (
    <PageLayout i18n={i18n} title={title}>
      {body && <PageText>{body}</PageText>}
      {!isDoneElsewhere && <PageText>{msgStr("tcNothingChanged")}</PageText>}
      {wayBack ? (
        <ButtonLink href={wayBack}>{msgStr("tcBackToApp")}</ButtonLink>
      ) : (
        <PageText>{msgStr("tcClosePage")}</PageText>
      )}
      {traceId && (
        <PageText muted>{msgStr("traceIdSupportMessage", traceId)}</PageText>
      )}
    </PageLayout>
  )
}
