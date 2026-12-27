import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import { type ReactNode, useEffect, useState } from "react"
import type { KcContext } from "../KcContext"
import type { I18n } from "../i18n"
import { forget, recall, remember } from "../lib/tabMemory"
import { reloadPage, useReloadOnReturn } from "../lib/useReloadOnReturn"
import { PageLayout } from "./PageLayout"
import { PageLink } from "./PageLink"
import { PageNotice } from "./PageNotice"
import { PageText } from "./PageText"
import { QuietLine } from "./QuietLine"
import { ServerMessage } from "./ServerMessage"

type WaitForEmailProps = {
  kcContext: KcContext
  i18n: I18n
  address: string
  body: string
  /** Beside "Send again". */
  link?: ReactNode
  children?: ReactNode
}

/** "Open the email, then come back": the page that reloads itself. */
export const WaitForEmail = ({
  kcContext,
  i18n,
  address,
  body,
  link,
  children,
}: WaitForEmailProps) => {
  const { msgStr } = i18n
  const [asked] = useState(() => recall("asked"))
  useEffect(() => forget("asked"), [])
  useReloadOnReturn()
  const failed = kcContext.message?.type === "error"

  return (
    <PageLayout
      i18n={i18n}
      symbol={{ icon: <MailOutlineRounded /> }}
      title={msgStr("tcWaitTitle")}
      text={
        <>
          <Box component="strong" sx={{ color: "fg.default" }}>
            {address}
          </Box>
          <br />
          {body}
        </>
      }
    >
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
      <Stack>
        <PageText>{msgStr("tcNothingYet")}</PageText>
        <QuietLine apart>
          <PageLink
            href={kcContext.url.loginAction}
            onClick={() => remember("asked", "again")}
          >
            {msgStr("tcSendAgain")}
          </PageLink>
          {link}
        </QuietLine>
      </Stack>
      {children}
    </PageLayout>
  )
}
