import HistoryRounded from "@mui/icons-material/HistoryRounded"
import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"

export const PageExpiredPage = ({
  kcContext: { url },
  i18n,
}: PageProps<"login-page-expired.ftl">) => (
  <PageLayout
    i18n={i18n}
    symbol={{ icon: <HistoryRounded /> }}
    title={i18n.msgStr("tcPageExpiredTitle")}
  >
    <ButtonLink href={url.loginAction}>{i18n.msgStr("tcContinue")}</ButtonLink>
    <ButtonLink secondary href={url.loginRestartFlowUrl}>
      {i18n.msgStr("tcStartAgain")}
    </ButtonLink>
  </PageLayout>
)
