import { GettingStartedEnUI } from "./GettingStartedEnUI"
import { TroubleshootingEnUI } from "./TroubleshootingEnUI"
import { FeedbackEnUI } from "./FeedbackEnUI"

/** The help page in English, section by section. */
export function SupportEnUI() {
  return (
    <>
      <GettingStartedEnUI />
      <TroubleshootingEnUI />
      <FeedbackEnUI />
    </>
  )
}
