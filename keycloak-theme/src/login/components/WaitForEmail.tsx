import Button from "@mui/material/Button"
import { type ReactNode, useEffect, useState } from "react"
import type { KcContext } from "../KcContext"
import type { I18n } from "../i18n"
import { forget, recall, remember } from "../lib/tabMemory"
import { reloadPage, useReloadOnReturn } from "../lib/useReloadOnReturn"
import { PageLayout } from "./PageLayout"
import { PageLink } from "./PageLink"
import { PageNotice } from "./PageNotice"
import { PageText } from "./PageText"
import { ServerMessage } from "./ServerMessage"

type WaitForEmailProps = {
  kcContext: KcContext
  i18n: I18n
  address: string
  body: string
  children?: ReactNode
}

/** "Open the email, then come back": the page that reloads itself. */
export const WaitForEmail = ({
  kcContext,
  i18n,
  address,
  body,
  children,
}: WaitForEmailProps) => {
  const { msgStr } = i18n
  const [asked] = useState(() => recall("asked"))
  useEffect(() => forget("asked"), [])
  useReloadOnReturn()
  const failed = kcContext.message?.type === "error"

  return (
    <PageLayout i18n={i18n} title={msgStr("tcWaitTitle", address)}>
      <PageText>{body}</PageText>
      <ServerMessage kcContext={kcContext} />
      {asked === "done" && !failed && (
        <PageNotice type="info">{msgStr("tcNotConfirmedYet")}</PageNotice>
      )}
      {asked === "again" && !failed && (
        <PageNotice type="success">{msgStr("tcSentAgain")}</PageNotice>
      )}
      <Button
        variant="contained"
        size="large"
        fullWidth
        onClick={() => {
          remember("asked", "done")
          reloadPage()
        }}
      >
        {msgStr("tcDone")}
      </Button>
      <PageText muted>{msgStr("tcNothingYet")}</PageText>
      <PageLink
        href={kcContext.url.loginAction}
        onClick={() => remember("asked", "again")}
      >
        {msgStr("tcSendAgain")}
      </PageLink>
      {children}
    </PageLayout>
  )
}
