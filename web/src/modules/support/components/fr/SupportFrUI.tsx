import { GettingStartedFrUI } from "./GettingStartedFrUI"
import { TroubleshootingFrUI } from "./TroubleshootingFrUI"
import { FeedbackFrUI } from "./FeedbackFrUI"

/** The help page in French, section by section. */
export function SupportFrUI() {
  return (
    <>
      <GettingStartedFrUI />
      <TroubleshootingFrUI />
      <FeedbackFrUI />
    </>
  )
}
