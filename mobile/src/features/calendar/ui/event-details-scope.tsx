import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform } from "react-native"

import { NativeListRadioDialog } from "@/components/chrome"

export type SessionScope = "this" | "all"

export interface SessionScopeRequest {
  /** The action's own name ("Mark as exam", "Hide"), used as the title. */
  title: string
  /** Synced sessions sharing this course's title, this one included. */
  sessions: number
  destructive?: boolean | undefined
  onThisSession: () => void
  onAllSessions: () => void
}

export const SCOPE_DIALOG_TEST_ID = "event-details-scope"

// One verb per menu item, then the scope: the course's only session applies
// at once, a recurring one asks "this session or all sessions" the way each
// platform's calendar asks about a recurring event. iOS shows the system alert
// (stacked buttons, destructive red for Hide); Android shows the M3
// confirmation dialog, "This session" preselected, Cancel / OK.
export function useSessionScopePicker(): {
  chooseScope: (request: SessionScopeRequest) => void
  scopeDialog: ReactNode
} {
  const { t } = useTranslation()
  const [request, setRequest] = useState<SessionScopeRequest | null>(null)
  const thisLabel = t("eventDetails.scope.thisSession")
  const allLabel = t("eventDetails.scope.allSessions")

  const chooseScope = (next: SessionScopeRequest) => {
    if (next.sessions <= 1) {
      next.onThisSession()
      return
    }
    if (Platform.OS !== "ios") {
      setRequest(next)
      return
    }
    const style = next.destructive === true ? "destructive" : "default"
    Alert.alert(next.title, undefined, [
      { text: thisLabel, style, onPress: next.onThisSession },
      { text: allLabel, style, onPress: next.onAllSessions },
      { text: t("common.cancel"), style: "cancel" },
    ])
  }

  const apply = (scope: SessionScope) => {
    setRequest(null)
    if (scope === "all") request?.onAllSessions()
    else request?.onThisSession()
  }

  const scopeDialog = (
    <NativeListRadioDialog<SessionScope>
      visible={request !== null}
      title={request?.title ?? ""}
      cancelLabel={t("common.cancel")}
      confirmLabel={t("common.ok")}
      value="this"
      options={[
        { value: "this", label: thisLabel },
        { value: "all", label: allLabel },
      ]}
      testID={SCOPE_DIALOG_TEST_ID}
      onSelect={apply}
      onDismiss={() => setRequest(null)}
    />
  )

  return { chooseScope, scopeDialog }
}
