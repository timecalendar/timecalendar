import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { returnToAppUrl } from "../lib/returnToApp"
import { plainText, splitFirstSentence } from "../lib/texts"

export const ErrorPage = ({ kcContext, i18n }: PageProps<"error.ftl">) => {
  const { client, message, skipLink, traceId } = kcContext
  const { msgStr } = i18n
  const { title, body } = splitFirstSentence(plainText(message.summary))
  const wayBack =
    returnToAppUrl(window.location.href) ??
    (skipLink ? undefined : client?.baseUrl)

  return (
    <PageLayout i18n={i18n} title={title}>
      {body && <PageText>{body}</PageText>}
      <PageText>{msgStr("tcNothingChanged")}</PageText>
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
