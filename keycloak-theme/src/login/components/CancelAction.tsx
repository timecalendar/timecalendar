import type { KcContext } from "../KcContext"
import type { I18n } from "../i18n"
import { SubmitButton } from "./SubmitButton"

type CancelActionProps = { kcContext: KcContext; i18n: I18n }

/** The way back when the app itself opened the page, from the settings. */
export const CancelAction = ({ kcContext, i18n }: CancelActionProps) =>
  "isAppInitiatedAction" in kcContext && kcContext.isAppInitiatedAction ? (
    <SubmitButton secondary name="cancel-aia" value="true">
      {i18n.msgStr("tcCancel")}
    </SubmitButton>
  ) : null
