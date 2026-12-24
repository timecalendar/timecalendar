import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import MenuItem from "@mui/material/MenuItem"
import { useTranslation } from "react-i18next"
import { isSignedIn, isStopped } from "../business/accountState"
import { useStorageLine } from "../business/useStorageLine"
import { useAccount, useAccountSheet } from "../data/accountContext"

/** "Account and sync" in the menu of the calendar, with its state once signed in. */
export function AccountMenuItem({ onSelect }: { onSelect: () => void }) {
  const { t } = useTranslation("account")
  const { state } = useAccount()
  const sheet = useAccountSheet()
  const storageLine = useStorageLine(state)
  const secondary = isStopped(state)
    ? t("paused")
    : isSignedIn(state)
      ? storageLine
      : null
  return (
    <MenuItem
      onClick={() => {
        onSelect()
        sheet.open()
      }}
    >
      <ListItemIcon>
        <AccountCircleOutlined fontSize="small" />
      </ListItemIcon>
      <ListItemText
        primary={t("title")}
        secondary={secondary}
        sx={{ maxWidth: 260, whiteSpace: "normal" }}
      />
    </MenuItem>
  )
}
