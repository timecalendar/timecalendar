import { useAccountServer } from "@/features/account/data/leaving"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { OtherDevicesRow } from "@/features/account/ui/leaving"

function OtherDevices() {
  return <OtherDevicesRow server={useAccountServer()} />
}

export const otherDevicesPart = accountPart(
  "otherDevices",
  SIGNED_IN,
  OtherDevices,
)
