import { router, Stack, useFocusEffect } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { Share } from "react-native"

import { reportImport } from "@/features/calendar-sources/ui/import-support"
import { useLinkImport } from "@/features/calendar-sources/ui/use-link-import"
import {
  useImportCreateFields,
  useImportDraft,
  useProtectedImportRoute,
} from "@/features/onboarding"
import { recordUnknownError } from "@/firebase"
import { useTheme } from "@/theme"

import { RepairLinkView } from "./repair-link-view"
import { useRecoveryTexts } from "./use-recovery-texts"

// The step of the import journey after a link that gave no calendar. The link
// form and the QR scan push it. Back returns to them with nothing lost.
export default function RepairLinkScreen() {
  const theme = useTheme()
  const { noLink } = useRecoveryTexts()
  const { draft, failedImport, state } = useImportDraft()
  const fields = useImportCreateFields()
  const legal = useProtectedImportRoute("manual", "/onboarding/repair-link")
  const { start, pending, brokenUrl } = useLinkImport()

  // Opened from outside the journey: there is nothing to repair.
  const isLost = legal && failedImport === null
  useFocusEffect(() => {
    if (isLost) router.replace("/onboarding/import")
  })

  if (!legal || failedImport === null) return null

  // The guide the student has just read, for a school out of the list too, and
  // the screen they picked in it.
  const readGuide =
    state.phase === "completed" && state.variants?.asking !== true
      ? state.snapshot.providerSlug
      : null
  const schoolGuide =
    draft?.institution.kind === "listed"
      ? draft.institution.school.exportGuide.providerSlug
      : null

  const openPage = (url: string) =>
    void WebBrowser.openBrowserAsync(url, {
      controlsColor: theme.primaryStrong,
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    }).catch((error: unknown) =>
      recordUnknownError(error, "calendar-sources/open-link-page"),
    )

  return (
    <>
      <Stack.Screen options={{ title: "", gestureEnabled: !pending }} />
      <RepairLinkView
        failed={failedImport}
        assistant={readGuide ?? schoolGuide}
        pending={pending}
        isBroken={brokenUrl !== null}
        onNewLink={start}
        onTryAgain={() => start(failedImport.url)}
        onOpenPage={openPage}
        onAddByHand={() => router.push("/personal-event-form")}
        onSendMessage={() =>
          void Share.share({ message: noLink.message }).catch(() => undefined)
        }
        onReport={() => reportImport(brokenUrl ?? failedImport.url, fields)}
        onScanAgain={
          state.phase === "completed" && state.manualHandoff === "qr"
            ? () => router.back()
            : undefined
        }
      />
    </>
  )
}
