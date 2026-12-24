import type { KcContext } from "../KcContext"
import type { I18n } from "../i18n"
import { PostForm } from "./PostForm"
import { SubmitButton } from "./SubmitButton"

type TryAnotherWayProps = { kcContext: KcContext; i18n: I18n }

export const TryAnotherWay = ({ kcContext, i18n }: TryAnotherWayProps) =>
  kcContext.auth?.showTryAnotherWayLink ? (
    <PostForm action={kcContext.url.loginAction}>
      <SubmitButton secondary name="tryAnotherWay" value="on">
        {i18n.msgStr("tcTryAnotherWay")}
      </SubmitButton>
    </PostForm>
  ) : null
