import { DeletionAction } from "../components/DeletionAction"
import type { DeletionActionProps } from "../components/DeletionAction"
import { DeletionEffectUI } from "../components/DeletionEffectUI"
import { DeletionLayoutUI } from "../components/DeletionLayoutUI"
import { WriteToSupportUI } from "../components/WriteToSupportUI"

export type AccountDeletionPageProps = DeletionActionProps

/**
 * Deletes an account without the app, in one language. Where the website has
 * no sign-in, it only says where to write.
 */
export function AccountDeletionPage({
  lang,
  state,
  notice,
}: AccountDeletionPageProps) {
  const isOffered = state.status !== "notOffered"
  return (
    <DeletionLayoutUI lang={lang} isOffered={isOffered}>
      {isOffered && (
        <>
          <DeletionEffectUI lang={lang} />
          <DeletionAction lang={lang} state={state} notice={notice} />
        </>
      )}
      <WriteToSupportUI lang={lang} isAlone={!isOffered} />
    </DeletionLayoutUI>
  )
}
