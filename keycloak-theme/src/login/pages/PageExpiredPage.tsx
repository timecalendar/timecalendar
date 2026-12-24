import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"

export const PageExpiredPage = ({
  kcContext: { url },
  i18n,
}: PageProps<"login-page-expired.ftl">) => (
  <PageLayout i18n={i18n} title={i18n.msgStr("tcPageExpiredTitle")}>
    <PageText>{i18n.msgStr("tcPageExpiredBody")}</PageText>
    <ButtonLink href={url.loginAction}>{i18n.msgStr("tcContinue")}</ButtonLink>
    <ButtonLink secondary href={url.loginRestartFlowUrl}>
      {i18n.msgStr("tcStartAgain")}
    </ButtonLink>
  </PageLayout>
)
