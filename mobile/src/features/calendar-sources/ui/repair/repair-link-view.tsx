import {
  GUIDE_SCREENS,
  isSecret,
  type LinkGuide as LinkGuideName,
  planRecovery,
  recoveryIntro,
  shortenPasted,
} from "@timecalendar/client-core/import-recovery"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  KeyboardSafeActionLayout,
  RootPage,
  ThemedText,
} from "@/design"
import type { FailedImport } from "@/features/calendar-sources/data"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { useFocusOnChange } from "@/hooks/use-focus-on-change"
import { Spacing } from "@/theme"

import { LinkComparison, PastedLink } from "./link-card"
import { LinkGuide } from "./link-guide"
import { RecoveryActions } from "./recovery-actions"
import { useRecoveryTexts } from "./use-recovery-texts"
import { WithoutLink } from "./without-link"

export interface RepairLinkViewProps {
  failed: FailedImport
  /** The export assistant of the picked school, like `ade`. */
  assistant: string | null
  pending: boolean
  /** The last try met a problem of TimeCalendar or of the network. */
  isBroken: boolean
  onNewLink: (link: string) => void
  onTryAgain: () => void
  onOpenPage: (url: string) => void
  onAddByHand: () => void
  onSendMessage: () => void
  onReport: () => void
  /** Only for a link that came from a QR code. */
  onScanAgain?: (() => void) | undefined
}

/**
 * The step after a link that gave no calendar: what it is, why it cannot work,
 * and what to do next. One import in four goes through it, so it is a part of
 * the journey and not an error message.
 */
export function RepairLinkView({
  failed,
  assistant,
  pending,
  isBroken,
  onNewLink,
  onTryAgain,
  onOpenPage,
  onAddByHand,
  onSendMessage,
  onReport,
  onScanAgain,
}: RepairLinkViewProps) {
  const { t } = useTranslation()
  const texts = useRecoveryTexts()
  const recovery = planRecovery(failed.failure, { assistant })
  const { next, reason, linkPage, words } = recovery
  const { title } = texts.reasons[words]
  const isRepeated = failed.repeats > 0
  const intro = recoveryIntro(texts, recovery, {
    isRepeated,
    fromGroups: false,
  })
  const shown = shortenPasted(failed.url)

  // The steps the student chose stay, unless the next link tells better.
  const found = `${reason} ${recovery.guides.join(" ")}`
  const [chosen, setChosen] = useState<{
    found: string
    guides: readonly LinkGuideName[]
  } | null>(null)
  const guides = chosen?.found === found ? chosen.guides : recovery.guides
  // Both screens of ADE give the same link.
  const [linkHolds = null, another] = new Set(
    guides.map((name) => GUIDE_SCREENS[name].linkHolds),
  )

  // For this failure only: after the next one, the page comes first again.
  const [openedFor, setOpenedFor] = useState<FailedImport | null>(null)
  const isPasteNext =
    openedFor === failed || (linkPage === null && guides.length === 1)

  // Said once, when the step opens. The next explanation takes the place of the
  // last one, so the screen reader goes back to the top.
  useErrorAnnouncement(title, { native: true, key: "opened" })
  const titleRef = useFocusOnChange(String(failed.failedBefore))

  const openPage = linkPage ? (
    <Button
      variant={isPasteNext ? "outlined" : "filled"}
      testID="repair-link-open-page"
      accessibilityRole="link"
      label={texts.openPage}
      icon={{ ios: "arrow.up.right", android: "open_in_new" }}
      iconPosition="trailing"
      disabled={pending}
      onPress={() => {
        setOpenedFor(failed)
        onOpenPage(linkPage)
      }}
    />
  ) : null

  return (
    <RootPage scrollsUnderHeader testID="repair-link-content" lane="readable">
      {() => (
        <KeyboardSafeActionLayout
          // The next explanation starts at the top, with an empty field.
          key={failed.failedBefore}
          testID="repair-link-layout"
          contentContainerStyle={styles.content}
          actionContainerStyle={styles.actions}
          actions={
            <RecoveryActions
              recovery={recovery}
              failedLink={failed.url}
              isLater={!isPasteNext}
              pending={pending}
              isBroken={isBroken}
              onNewLink={onNewLink}
              onTryAgain={onTryAgain}
              onAddByHand={onAddByHand}
            />
          }
        >
          <View style={styles.head}>
            <ThemedText ref={titleRef} type="title" testID="repair-link-title">
              {title}
            </ThemedText>
            {intro ? <ThemedText tone="secondary">{intro}</ThemedText> : null}
          </View>
          {next === "new_link" ? (
            <>
              {recovery.isAnotherThing ? (
                <LinkComparison
                  pasted={shown}
                  linkHolds={another === undefined ? linkHolds : null}
                />
              ) : isSecret(reason) || !shown ? null : (
                <PastedLink link={shown} />
              )}
              <LinkGuide
                guides={guides}
                openPage={openPage}
                onChange={(to) => setChosen({ found, guides: to })}
              />
            </>
          ) : null}
          {next === "try_again" ? <PastedLink link={shown} /> : null}
          {next === "no_link" || (next === "try_again" && isRepeated) ? (
            <WithoutLink
              disabled={pending}
              // Without any link to wait for, it is the button at the bottom.
              {...(next === "no_link" ? { onSendMessage } : { onAddByHand })}
            />
          ) : null}
          {onScanAgain || reason === "unknown" || isRepeated || isBroken ? (
            <View style={styles.others}>
              {onScanAgain ? (
                <Button
                  variant="text"
                  testID="repair-link-scan-again"
                  label={t("calendarSources.repair.scanAgain")}
                  icon={{
                    ios: "qrcode.viewfinder",
                    android: "qr_code_scanner",
                  }}
                  disabled={pending}
                  onPress={onScanAgain}
                />
              ) : null}
              {reason === "unknown" || isRepeated || isBroken ? (
                <Button
                  variant="text"
                  testID="repair-link-report"
                  accessibilityRole="link"
                  accessibilityHint={t("calendarSources.icalUrl.reportHint")}
                  label={t("calendarSources.icalUrl.report")}
                  disabled={pending}
                  onPress={onReport}
                />
              ) : null}
            </View>
          ) : null}
        </KeyboardSafeActionLayout>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  // Its first line is a separator, right where the steps end.
  actions: { paddingTop: 0 },
  head: { gap: Spacing.two },
  // The words start where those above do.
  others: { alignItems: "flex-start", marginStart: -Spacing.twoHalf },
})
