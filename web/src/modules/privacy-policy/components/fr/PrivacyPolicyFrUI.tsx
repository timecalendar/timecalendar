import { OverviewFrUI } from "./OverviewFrUI"
import { ServerDataFrUI } from "./ServerDataFrUI"
import { ProcessingFrUI } from "./ProcessingFrUI"
import { RightsFrUI } from "./RightsFrUI"

/** The privacy policy in French, section by section. */
export function PrivacyPolicyFrUI() {
  return (
    <>
      <OverviewFrUI />
      <ServerDataFrUI />
      <ProcessingFrUI />
      <RightsFrUI />
    </>
  )
}
