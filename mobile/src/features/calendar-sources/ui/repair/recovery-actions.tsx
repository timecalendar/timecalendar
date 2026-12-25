import type { ImportRecovery } from "@timecalendar/client-core/import-recovery"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, FieldError, Separator, ThemedText } from "@/design"

import { NewLinkForm } from "./new-link-form"
import { useRecoveryTexts } from "./use-recovery-texts"

/** Under the step, always in reach of the thumb: the new link, or one more try. */
export function RecoveryActions({
  recovery,
  failedLink,
  isLater,
  pending,
  isBroken,
  onNewLink,
  onTryAgain,
  onAddByHand,
}: {
  recovery: ImportRecovery
  failedLink: string
  isLater: boolean
  pending: boolean
  /** A problem of TimeCalendar or of the network, that says nothing of the link. */
  isBroken: boolean
  onNewLink: (link: string) => void
  onTryAgain: () => void
  onAddByHand: () => void
}) {
  const { t } = useTranslation()
  const texts = useRecoveryTexts()
  const [otherLink, setOtherLink] = useState(false)
  const showsForm = recovery.next === "new_link" || otherLink
  const mainAction = (
    <MainAction
      next={recovery.next}
      isSecond={showsForm}
      pending={pending}
      onTryAgain={onTryAgain}
      onAddByHand={onAddByHand}
    />
  )

  return (
    <>
      <Separator />
      {pending ? (
        <ThemedText
          testID="repair-link-pending"
          type="callout"
          tone="secondary"
          accessibilityLiveRegion="polite"
        >
          {texts.paste.pending}
        </ThemedText>
      ) : null}
      {isBroken && !pending ? (
        <FieldError
          testID="repair-link-broken"
          message={t("calendarSources.icalUrl.serverError")}
        />
      ) : null}
      {showsForm ? (
        <>
          <NewLinkForm
            failedLink={failedLink}
            isLater={isLater}
            pending={pending}
            onSubmit={onNewLink}
          />
          {mainAction}
        </>
      ) : (
        <>
          {mainAction}
          <Button
            variant="text"
            size="large"
            testID="repair-link-other-link"
            label={
              recovery.next === "try_again"
                ? texts.tryAgain.otherLink
                : texts.noLink.otherLink
            }
            disabled={pending}
            onPress={() => setOtherLink(true)}
          />
        </>
      )}
    </>
  )
}

/** What to do when the link itself is not the problem. */
function MainAction({
  next,
  isSecond,
  pending,
  onTryAgain,
  onAddByHand,
}: {
  next: ImportRecovery["next"]
  /** The field for another link comes first. */
  isSecond: boolean
  pending: boolean
  onTryAgain: () => void
  onAddByHand: () => void
}) {
  const { tryAgain, noLink } = useRecoveryTexts()
  const variant = isSecond ? "text" : "filled"
  if (next === "try_again") {
    return (
      <Button
        variant={variant}
        size="large"
        testID="repair-link-try-again"
        label={tryAgain.button}
        {...(isSecond ? { disabled: pending } : { busy: pending })}
        onPress={onTryAgain}
      />
    )
  }
  if (next !== "no_link") return null
  return (
    <>
      {isSecond ? null : (
        <ThemedText type="callout" tone="secondary">
          {noLink.addByHandBody}
        </ThemedText>
      )}
      <Button
        variant={variant}
        size="large"
        testID="repair-link-by-hand"
        label={noLink.addByHand}
        disabled={pending}
        onPress={onAddByHand}
      />
    </>
  )
}
