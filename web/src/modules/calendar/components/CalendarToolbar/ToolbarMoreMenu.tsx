import KeyboardRounded from "@mui/icons-material/KeyboardRounded"
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import PrintRounded from "@mui/icons-material/PrintRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import Badge from "@mui/material/Badge"
import Divider from "@mui/material/Divider"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Tooltip from "@mui/material/Tooltip"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useThemeModeMenuItems } from "@timecalendar/design/components"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import { syncStatusLabel } from "./syncStatusLabel"
import type { ToolbarSyncState } from "./types"

export type ToolbarMoreMenuProps = {
  hasTimetable: boolean
  mobile: boolean
  sync: ToolbarSyncState
  onShowShortcuts: () => void
  onPrint: () => void
}

/**
 * The header menu: sync on phones, print and the keyboard shortcuts once
 * there is a timetable, then the theme choices.
 */
export function ToolbarMoreMenu({
  hasTimetable,
  mobile,
  sync,
  onShowShortcuts,
  onPrint,
}: ToolbarMoreMenuProps) {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const closeMenu = () => setAnchor(null)
  const themeMenuItems = useThemeModeMenuItems({ onSelect: closeMenu })
  const syncFailed = hasTimetable && mobile && sync.visible && sync.error
  const run = (action: () => void) => () => {
    closeMenu()
    action()
  }

  return (
    <>
      <Tooltip title={t("toolbar.menu")}>
        <IconButton
          aria-label={
            syncFailed ? t("toolbar.menuSyncFailed") : t("toolbar.menu")
          }
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <Badge variant="dot" color="error" invisible={!syncFailed}>
            <MoreHorizRounded />
          </Badge>
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={closeMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { minWidth: 210 } } }}
      >
        {hasTimetable && mobile && sync.visible && (
          <MenuItem disabled={sync.fetching} onClick={run(sync.onRefresh)}>
            <ListItemIcon sx={{ color: sync.error ? "error.main" : undefined }}>
              <SyncRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary={t("toolbar.sync")}
              secondary={
                sync.error ? t("toolbar.syncFailed") : syncStatusLabel(sync, t)
              }
            />
          </MenuItem>
        )}
        {hasTimetable && (
          <MenuItem onClick={run(onPrint)}>
            <ListItemIcon>
              <PrintRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t("toolbar.print")}</ListItemText>
          </MenuItem>
        )}
        {hasTimetable && !mobile && (
          <MenuItem onClick={run(onShowShortcuts)}>
            <ListItemIcon>
              <KeyboardRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t("toolbar.shortcuts")}</ListItemText>
          </MenuItem>
        )}
        {hasTimetable && <Divider sx={{ my: 0.5 }} />}
        {account && <account.AccountMenuItem onSelect={closeMenu} />}
        {account && <Divider sx={{ my: 0.5 }} />}
        {themeMenuItems}
      </Menu>
    </>
  )
}
