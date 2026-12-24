import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { DeletionLanguage } from "../constants"
import type { DeletableAccount } from "../types/deletion"

export type SignedInUIProps = {
  lang: DeletionLanguage
  account: DeletableAccount["status"]
  isSigningOut: boolean
  onDelete: () => void
  onSignOut: () => void
}

/** A signed-in student: delete when there is something to delete, or leave. */
export function SignedInUI({
  lang,
  account,
  isSigningOut,
  onDelete,
  onSignOut,
}: SignedInUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <>
      <p>
        {account === "open" ? t("action.signedIn") : t(`account.${account}`)}
      </p>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={3}>
        {account === "open" && (
          <AppButton color="error" onClick={onDelete} disabled={isSigningOut}>
            {t("action.delete")}
          </AppButton>
        )}
        <AppButton
          variant="outlined"
          onClick={onSignOut}
          loading={isSigningOut}
        >
          {t("action.signOut")}
        </AppButton>
      </Stack>
    </>
  )
}
