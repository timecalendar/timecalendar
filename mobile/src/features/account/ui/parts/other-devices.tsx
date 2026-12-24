import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"

// T29. "Sign out my other devices", and its confirmation.
function OtherDevices() {
  return null
}

export const otherDevicesPart = accountPart(
  "otherDevices",
  SIGNED_IN,
  OtherDevices,
)
