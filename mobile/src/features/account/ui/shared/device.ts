import { deviceType, DeviceType } from "expo-device"
import { useTranslation } from "react-i18next"

export type DeviceKind = "phone" | "tablet"

/** What the student calls the device, whatever the size of the window. */
export const DEVICE_KIND: DeviceKind =
  deviceType === DeviceType.TABLET ? "tablet" : "phone"

/** "this phone" or "this tablet", for the middle of a sentence. */
export function useDeviceName(kind: DeviceKind = DEVICE_KIND): string {
  const { t } = useTranslation()
  return t(`account.device.${kind}`)
}
