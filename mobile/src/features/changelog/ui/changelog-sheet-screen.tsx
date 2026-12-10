import { router, Stack } from "expo-router"
import { type RefObject, useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { useHeaderActions } from "@/components/chrome"
import { Button } from "@/design"
import {
  CHANGELOG_VERSION,
  getChangelogReleasesAfter,
} from "@/features/changelog/data"
import {
  getChangelogSeenVersion,
  setChangelogSeenVersion,
} from "@/features/changelog/store"

import { ChangelogContent } from "./changelog-content"

// Close and Continue can both fire, and the sheet can be the only route when
// opened by a direct link: dismiss once, and only what can be dismissed.
function dismissOnce(dismissing: RefObject<boolean>): void {
  if (dismissing.current) return
  dismissing.current = true
  if (router.canDismiss()) router.dismiss()
  else router.replace("/")
}

export function ChangelogSheetScreen() {
  const { t } = useTranslation()
  const [initialSeenVersion] = useState(
    () => getChangelogSeenVersion() ?? CHANGELOG_VERSION,
  )
  const acknowledged = useRef(false)
  const dismissing = useRef(false)
  const [releases] = useState(() =>
    getChangelogReleasesAfter(initialSeenVersion),
  )

  const acknowledge = useCallback(() => {
    if (acknowledged.current) return
    setChangelogSeenVersion(CHANGELOG_VERSION)
    acknowledged.current = true
  }, [])

  const acknowledgeAndDismiss = () => {
    acknowledge()
    dismissOnce(dismissing)
  }

  useEffect(() => acknowledge, [acknowledge])

  // Nothing unseen (a direct link, or a second presentation): close at once
  // rather than show an empty sheet.
  useEffect(() => {
    if (releases.length > 0) return
    acknowledge()
    dismissOnce(dismissing)
  }, [releases.length, acknowledge])

  const headerActions = useHeaderActions({
    right: [
      {
        label: t("changelog.close.label"),
        accessibilityLabel: t("changelog.close.label"),
        accessibilityHint: t("changelog.close.hint"),
        testID: "changelog-close",
        onPress: acknowledgeAndDismiss,
      },
    ],
  })

  const footer = (
    <Button
      variant="filled"
      label={t("changelog.continue.label")}
      accessibilityHint={t("changelog.continue.hint")}
      onPress={acknowledgeAndDismiss}
      testID="changelog-continue"
    />
  )

  return (
    <>
      <Stack.Screen
        options={{
          title: t("changelog.sheet.title"),
          ...headerActions,
        }}
      />
      <ChangelogContent footer={footer} releases={releases} />
    </>
  )
}
