import { OverviewEnUI } from "./OverviewEnUI"
import { ServerDataEnUI } from "./ServerDataEnUI"
import { ProcessingEnUI } from "./ProcessingEnUI"
import { RightsEnUI } from "./RightsEnUI"

/** The privacy policy in English, section by section. */
export function PrivacyPolicyEnUI() {
  return (
    <>
      <OverviewEnUI />
      <ServerDataEnUI />
      <ProcessingEnUI />
      <RightsEnUI />
    </>
  )
}
