import Apple from "@mui/icons-material/Apple"
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { isHiddenAddress, type DeletionLanguage } from "../constants"
import type { DeletableAccount } from "../types/deletion"
import { DeletionCardUI } from "./DeletionCardUI"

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
  const isApple = address !== null && isHiddenAddress(address)
  const signedIn = isApple
    ? t("action.signedInWithApple")
    : (address ?? t("action.signedIn"))
  return (
    <DeletionCardUI>
      {account === "open" ? (
        <Stack direction="row" spacing={3} sx={{ alignItems: "center" }}>
          {isApple ? (
            <Apple aria-hidden />
          ) : (
            <PersonOutlineRounded aria-hidden />
          )}
          <Typography
            sx={{
              minWidth: 0,
              overflowWrap: "anywhere",
              color: "text.primary",
              fontWeight: 500,
            }}
          >
            {signedIn}
          </Typography>
        </Stack>
      ) : (
        <Typography>{t(`account.${account}`)}</Typography>
      )}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={3}>
        {account === "open" && (
          <AppButton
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
      <Typography variant="body2">{t("action.session")}</Typography>
    </DeletionCardUI>
  )
}
