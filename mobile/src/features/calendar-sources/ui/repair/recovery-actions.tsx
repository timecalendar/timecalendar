import type { ImportRecovery } from "@timecalendar/client-core/import-recovery"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, FieldError, ThemedText } from "@/design"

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
}: {
  recovery: ImportRecovery
  failedLink: string
  isLater: boolean
  pending: boolean
  /** A problem of TimeCalendar or of the network, that says nothing of the link. */
  isBroken: boolean
  onNewLink: (link: string) => void
  onTryAgain: () => void
}) {
  const { t } = useTranslation()
  const texts = useRecoveryTexts()
  const [otherLink, setOtherLink] = useState(false)
  const canTryAgain = recovery.next === "try_again"
  const showsForm = recovery.next === "new_link" || otherLink
  const tryAgain = canTryAgain ? (
    <Button
      variant={showsForm ? "text" : "filled"}
      size="large"
      testID="repair-link-try-again"
      label={texts.tryAgain.button}
      {...(showsForm ? { disabled: pending } : { busy: pending })}
      onPress={onTryAgain}
    />
  ) : null

  return (
    <>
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
          {tryAgain}
        </>
      ) : (
        <>
          {tryAgain}
          <Button
            variant={canTryAgain ? "text" : "outlined"}
            size="large"
            testID="repair-link-other-link"
            label={
              canTryAgain ? texts.tryAgain.otherLink : texts.noLink.otherLink
            }
            disabled={pending}
            onPress={() => setOtherLink(true)}
          />
        </>
      )}
    </>
  )
}
