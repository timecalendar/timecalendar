import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"

// T25. The method and the address, always on top once signed in.
function Identity() {
  return null
}

export const identityPart = accountPart(
  "identity",
  ["joining", ...SIGNED_IN],
  Identity,
)
