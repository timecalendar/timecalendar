import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { isHiddenAddress, type DeletionLanguage } from "../constants"
import type { DeletableAccount } from "../types/deletion"

export type SignedInUIProps = {
  lang: DeletionLanguage
  address: string | null
  account: DeletableAccount["status"]
  /** The page hears a click. */
  isReady: boolean
  isSigningOut: boolean
  onDelete: () => void
  onSignOut: () => void
}

/** A signed-in student: delete when there is something to delete, or leave. */
export function SignedInUI({
  lang,
  address,
  account,
  isReady,
  isSigningOut,
  onDelete,
  onSignOut,
}: SignedInUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  const signedIn = () => {
    if (!address) return t("action.signedIn")
    if (isHiddenAddress(address)) return t("action.signedInWithApple")
    return t("action.signedInAs", { address })
  }
  return (
    <>
      <Box component="p" sx={{ overflowWrap: "anywhere" }}>
        {account === "open" ? signedIn() : t(`account.${account}`)}
      </Box>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={3}>
        {account === "open" && (
          <AppButton
            variant="outlined"
            color="error"
            startIcon={<DeleteOutlineRounded />}
            onClick={onDelete}
            disabled={!isReady || isSigningOut}
          >
            {t("action.delete")}
          </AppButton>
        )}
        <AppButton
          variant="outlined"
          onClick={onSignOut}
          disabled={!isReady}
          loading={isSigningOut}
        >
          {t("action.signOut")}
        </AppButton>
      </Stack>
    </>
  )
}
