import { useTranslation } from "react-i18next"

import { RootPage, StatusView } from "@/design"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"

/** Data here and in the account. T56 asks the question in place of this page. */
export function JoiningNotYet({
  device,
  onClose,
}: {
  device: DeviceKind
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <RootPage surface="grouped" lane="readable">
      <StatusView
        kind="empty"
        presentation="screen"
        title={t("account.joining.notYet.title")}
        caption={t("account.joining.notYet.caption", {
          device: useDeviceName(device),
        })}
        action={{
          label: t("account.joining.close"),
          onPress: onClose,
          testID: "joining-not-yet-close",
        }}
        testID="joining-not-yet"
      />
    </RootPage>
  )
}
