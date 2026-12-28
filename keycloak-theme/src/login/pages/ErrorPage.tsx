import CloudOffOutlined from "@mui/icons-material/CloudOffOutlined"
import LinkOffRounded from "@mui/icons-material/LinkOffRounded"
import PriorityHighRounded from "@mui/icons-material/PriorityHighRounded"
import TabUnselectedRounded from "@mui/icons-material/TabUnselectedRounded"
import { useState } from "react"
import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { returnToAppUrl } from "../lib/returnToApp"
import { recall } from "../lib/tabMemory"
import { plainText, splitFirstSentence } from "../lib/texts"

export const ErrorPage = ({ kcContext, i18n }: PageProps<"error.ftl">) => {
  const { client, message, skipLink } = kcContext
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

  const symbol = () => {
    if (isDoneElsewhere) return { icon: <TabUnselectedRounded /> }
    const icons = {
      [msgStr("expiredActionMessage")]: <LinkOffRounded />,
      [msgStr("internalServerError")]: <CloudOffOutlined />,
    }
    const icon = icons[text] ?? <PriorityHighRounded />
    return { icon, tone: "warning" as const }
  }

  return (
    <PageLayout i18n={i18n} symbol={symbol()} title={title} text={body}>
      {wayBack ? (
        <ButtonLink href={wayBack}>{msgStr("tcBackToApp")}</ButtonLink>
      ) : (
        <PageText>{msgStr("tcClosePage")}</PageText>
      )}
    </PageLayout>
  )
}
