import LinkRounded from "@mui/icons-material/LinkRounded"
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import PrintRounded from "@mui/icons-material/PrintRounded"
import { AppButton } from "@/design/components"
import { SearchButtonUI } from "@/modules/calendar/components/SearchButtonUI"
import { ActionIconUI } from "./ActionIconUI"
import type { PublicTimetableActions } from "./publicTimetableActions"
import { PublicTimetableActionsMenu } from "./PublicTimetableActionsMenu"

/** Search, print, copy, the header menu and "open in the web app". */
export function PublicTimetableActionsUI({
  mobile,
  onOpenInWebApp,
  onSearch,
  onShowShortcuts,
  onPrint,
  onCopyLink,
}: PublicTimetableActions & { mobile: boolean }) {
  return (
    <>
      <SearchButtonUI compact={mobile} onClick={onSearch} />
      {!mobile && (
        <>
          <ActionIconUI label="Imprimer" onClick={onPrint}>
            <PrintRounded />
          </ActionIconUI>
          <ActionIconUI label="Copier le lien" onClick={onCopyLink}>
            <LinkRounded />
          </ActionIconUI>
        </>
      )}
      <PublicTimetableActionsMenu
        mobile={mobile}
        onOpenInWebApp={onOpenInWebApp}
        onShowShortcuts={onShowShortcuts}
        onPrint={onPrint}
        onCopyLink={onCopyLink}
      />
      {!mobile && (
        <AppButton
          size="small"
          startIcon={<OpenInNewRounded />}
          onClick={onOpenInWebApp}
          sx={{ ml: 1, flexShrink: 0 }}
        >
          Ouvrir dans l’app web
        </AppButton>
      )}
    </>
  )
}
