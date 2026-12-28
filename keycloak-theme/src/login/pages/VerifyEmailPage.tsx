import { useEffect } from "react"
import type { PageProps } from "../KcContext"
import { PageLink } from "../components/PageLink"
import { WaitForEmail } from "../components/WaitForEmail"
import { remember } from "../lib/tabMemory"

export const VerifyEmailPage = ({
  kcContext,
  i18n,
}: PageProps<"login-verify-email.ftl">) => {
  const { hasPassword, url, user, verifyEmail } = kcContext
  const { msgStr } = i18n
  const address = verifyEmail ?? user?.email ?? ""
  useEffect(() => {
    remember("waitingForEmail", "yes")
    remember("email", address)
  }, [address])

  return (
    <WaitForEmail
      kcContext={kcContext}
      i18n={i18n}
      address={address}
      body={msgStr(hasPassword ? "tcWaitConfirm" : "tcWaitChoose")}
      link={
        <PageLink href={url.loginRestartFlowUrl}>
          {msgStr("tcChangeAddress")}
        </PageLink>
      }
    />
  )
}
