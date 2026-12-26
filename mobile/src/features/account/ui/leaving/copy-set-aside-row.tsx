import type { SetAside, SyncClient } from "@timecalendar/client-core/sync"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform } from "react-native"

import {
  ErrorNotice,
  haptics,
  ListRow,
  ListSection,
  pageBlockStyle,
} from "@/design"
import {
  type ConfirmPutBack,
  putBackCopy,
} from "@/features/account/data/leaving"
import { useFormatDay } from "@/features/account/ui/shared/day"
import { useDeviceName } from "@/features/account/ui/shared/device"
import { recordUnknownError } from "@/firebase"

/** With nobody signed in, no sheet offers the copy that a joining set aside. */
export function CopySetAsideRow({
  client,
  setAside,
  initialStep = "idle",
}: {
  client: SyncClient
  setAside: SetAside
  initialStep?: "idle" | "running" | "failed"
}) {
  const { t } = useTranslation()
  const device = useDeviceName()
  const date = useFormatDay()(setAside.savedAt)
  const [step, setStep] = useState(initialStep)

  // The question never opens over another screen.
  const isHere = useRef(false)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])

  const confirm: ConfirmPutBack = (count) =>
    new Promise((resolve) => {
      if (!isHere.current) return resolve(false)
      Alert.alert(
        t("account.leaving.copy.title", { date }),
        [
          t("account.leaving.copy.body", { device }),
          ...(count > 0
            ? [t("account.leaving.copy.warning", { count, device })]
            : []),
        ].join(" "),
        [
          {
            text: t("common.cancel"),
            style: "cancel",
            onPress: () => resolve(false),
          },
          {
            text: t("account.leaving.copy.confirm"),
            style: "destructive",
            onPress: () => resolve(true),
          },
        ],
      )
    })

  const putBack = async () => {
    setStep("running")
    let isDone = false
    let hasFailed = false
    try {
      isDone = await putBackCopy(client, confirm)
    } catch (error) {
      recordUnknownError(error, "account/put-back")
      hasFailed = true
    }
    if (isDone) haptics.success()
    setStep(hasFailed ? "failed" : "idle")
  }

  return (
    <>
      {step === "failed" ? (
        <ErrorNotice
          compact
          message={t("account.leaving.copy.failed")}
          style={pageBlockStyle}
          testID="account-put-back-problem"
        />
      ) : null}
      <ListSection footer={t("account.leaving.copy.result", { device })}>
        <ListRow
          label={t("account.leaving.putBack", { date })}
          // The copy takes the place of what the phone holds. Android keeps the
          // color of an ordinary row.
          destructive={Platform.OS === "ios"}
          onPress={() => void putBack()}
          disabled={step === "running"}
          testID="account-put-back"
        />
      </ListSection>
    </>
  )
}
