import { useTranslation } from "react-i18next"

import { RootPage, StatusView } from "@/design"
import type { JoiningFailure } from "@/features/account/data/joining"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"

/** Trying again at once cannot help: only a wait, or another sign-in. */
const FINAL: readonly JoiningFailure[] = ["newAccountsPaused", "otherAccount"]

type Props = {
  reason: JoiningFailure
  device: DeviceKind
  onRetry: () => void
  onClose: () => void
}

/** In the sheet. */
export function JoiningFailed(props: Props) {
  return (
    <RootPage surface="grouped" lane="readable">
      <FailureMessage presentation="screen" {...props} />
    </RootPage>
  )
}

export function FailureMessage({
  presentation,
  reason,
  device,
  onRetry,
  onClose,
}: Props & { presentation: "screen" | "inline" }) {
  const { t } = useTranslation()
  const names = { device: useDeviceName(device) }
  const close = {
    label: t("account.joining.close"),
    onPress: onClose,
    testID: "joining-failed-close",
  }
  const retry = {
    label: t("account.joining.retry"),
    onPress: onRetry,
    testID: "joining-failed-retry",
  }
  const isFinal = FINAL.includes(reason)
  return (
    <StatusView
      kind="error"
      presentation={presentation}
      title={t(`account.joining.failed.${reason}.title`, names)}
      caption={t(`account.joining.failed.${reason}.caption`, names)}
      action={isFinal ? close : retry}
      {...(isFinal ? {} : { secondaryAction: close })}
      announcementKey={reason}
      testID="joining-failed"
    />
  )
}
