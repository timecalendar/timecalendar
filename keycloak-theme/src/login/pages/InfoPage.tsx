import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { nameProviders } from "../lib/providerName"
import { plainText, splitFirstSentence } from "../lib/texts"

export const InfoPage = ({ kcContext, i18n }: PageProps<"info.ftl">) => {
  const {
    actionUri,
    client,
    message,
    messageHeader,
    pageRedirectUri,
    requiredActions,
    skipLink,
  } = kcContext
  const { advancedMsgStr, msgStr } = i18n
  const text = nameProviders(plainText(message.summary))
  // Keycloak gives a finished text on some pages, and the name of one on others.
  const { title, body } = messageHeader
    ? {
        title: nameProviders(plainText(advancedMsgStr(messageHeader))),
        body: text,
      }
    : splitFirstSentence(text)
  const wayBack = skipLink ? undefined : (pageRedirectUri ?? client.baseUrl)

  return (
    <PageLayout i18n={i18n} title={title}>
      {body && <PageText>{body}</PageText>}
      {requiredActions?.map((action) => (
        <PageText key={action}>
          {advancedMsgStr(`requiredAction.${action}`)}
        </PageText>
      ))}
      {actionUri ? (
        <ButtonLink href={actionUri}>{msgStr("tcContinue")}</ButtonLink>
      ) : (
        wayBack && (
          <ButtonLink href={wayBack}>{msgStr("tcBackToApp")}</ButtonLink>
        )
      )}
    </PageLayout>
  )
}
