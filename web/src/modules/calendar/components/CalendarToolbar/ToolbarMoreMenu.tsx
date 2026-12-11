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
import { useThemeModeMenuItems } from "@/design/components"
import { syncStatusLabel } from "./syncStatusLabel"
import type { ToolbarSyncState } from "./types"

export type ToolbarMoreMenuProps = {
  hasCalendars: boolean
  mobile: boolean
  sync: ToolbarSyncState
  onShowShortcuts: () => void
  onPrint: () => void
}

/**
 * The header menu: sync on phones, print and the keyboard shortcuts once a
 * calendar exists, then the theme choices.
 */
export function ToolbarMoreMenu({
  hasCalendars,
  mobile,
  sync,
  onShowShortcuts,
  onPrint,
}: ToolbarMoreMenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const closeMenu = () => setAnchor(null)
  const themeMenuItems = useThemeModeMenuItems({ onSelect: closeMenu })
  const syncFailed = hasCalendars && mobile && sync.visible && sync.error
  const run = (action: () => void) => () => {
    closeMenu()
    action()
  }

  return (
    <>
      <Tooltip title="Menu">
        <IconButton
          aria-label={syncFailed ? "Menu (synchronisation échouée)" : "Menu"}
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
        {hasCalendars && mobile && sync.visible && (
          <MenuItem disabled={sync.fetching} onClick={run(sync.onRefresh)}>
            <ListItemIcon sx={{ color: sync.error ? "error.main" : undefined }}>
              <SyncRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary="Synchroniser"
              secondary={
                sync.error
                  ? "Échec de la synchronisation"
                  : syncStatusLabel(sync)
              }
            />
          </MenuItem>
        )}
        {hasCalendars && (
          <MenuItem onClick={run(onPrint)}>
            <ListItemIcon>
              <PrintRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>Imprimer</ListItemText>
          </MenuItem>
        )}
        {hasCalendars && !mobile && (
          <MenuItem onClick={run(onShowShortcuts)}>
            <ListItemIcon>
              <KeyboardRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>Raccourcis clavier</ListItemText>
          </MenuItem>
        )}
        {hasCalendars && <Divider sx={{ my: 0.5 }} />}
        {themeMenuItems}
      </Menu>
    </>
  )
}
