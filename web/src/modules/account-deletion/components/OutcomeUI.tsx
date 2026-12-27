import CheckRounded from "@mui/icons-material/CheckRounded"
import Alert, { type AlertColor } from "@mui/material/Alert"
import Box from "@mui/material/Box"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@timecalendar/design/components"
import type { DeletionLanguage } from "../constants"

/** What just happened, after a deletion, a sign-out or a sign-in. */
export type Outcome =
  | "deleted"
  /** Deleted, and the student removes the access at Apple. */
  | "deletedApple"
  | "unknown"
  | "notOffered"
  | "changed"
  | "signedOut"
  | "signOutChanged"
  | "signOutUnavailable"
  | "signInFailed"
  | "signInUnavailable"
  /** Apple answered for another account than the one of the page. */
  | "appleOtherPerson"

const OUTCOMES = {
  deleted: ["success", "result.deleted", "result.deletedDevices"],
  deletedApple: [
    "success",
    "result.deleted",
    "result.deletedDevices",
    "result.apple",
  ],
  unknown: ["warning", "result.unknown"],
  notOffered: ["info", "result.notOffered"],
  changed: ["info", "result.changed"],
  signedOut: ["success", "result.signedOut", "result.signedOutProvider"],
  signOutChanged: ["info", "result.signOutChanged"],
  signOutUnavailable: ["error", "result.signOutUnavailable"],
  signInFailed: ["error", "notice.failed"],
  signInUnavailable: ["warning", "notice.unavailable"],
  appleOtherPerson: ["error", "notice.otherPerson"],
} as const satisfies Record<Outcome, readonly [AlertColor, ...string[]]>

export type OutcomeUIProps = { lang: DeletionLanguage; outcome: Outcome }

/** The outcome takes the focus: the button that led to it may be gone. */
export function OutcomeUI({ lang, outcome }: OutcomeUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.focus(), [outcome])
  const [severity, ...texts] = OUTCOMES[outcome]
  const [title, ...rest] = texts
  if (severity === "success")
    return (
      <Box ref={ref} role="alert" tabIndex={-1} sx={{ outline: "none", py: 4 }}>
        <EmptyState
          size="sheet"
          icon={<CheckRounded />}
          tone="success"
          title={t(title)}
          titleComponent="p"
          description={rest.map((text) => (
            <p key={text}>{t(text)}</p>
          ))}
        />
      </Box>
    )
  return (
    <Alert
      ref={ref}
      severity={severity}
      tabIndex={-1}
      sx={{ "& p + p": { mt: 2 } }}
    >
      {texts.map((text) => (
        <p key={text}>{t(text)}</p>
      ))}
    </Alert>
  )
}
