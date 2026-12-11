import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DriveFileRenameOutlineRounded from "@mui/icons-material/DriveFileRenameOutlineRounded"
import LinkRounded from "@mui/icons-material/LinkRounded"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import type { SavedCalendar } from "../../types"

export type CalendarMenuUIProps = {
  anchor: HTMLElement | null
  /** The calendar the menu acts on; null while it is closed. */
  calendar: SavedCalendar | null
  onClose: () => void
  onRename: () => void
  onCopyLink: () => void
  onRemove: () => void
}

/** A calendar's actions: rename, share, remove. */
export function CalendarMenuUI({
  anchor,
  calendar,
  onClose,
  onRename,
  onCopyLink,
  onRemove,
}: CalendarMenuUIProps) {
  return (
    <Menu anchorEl={anchor} open={calendar !== null} onClose={onClose}>
      <MenuItem onClick={onRename}>
        <ListItemIcon>
          <DriveFileRenameOutlineRounded fontSize="small" />
        </ListItemIcon>
        <ListItemText>Renommer</ListItemText>
      </MenuItem>
      {calendar && (
        <MenuItem onClick={onCopyLink}>
          <ListItemIcon>
            <LinkRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>Copier le lien de partage</ListItemText>
        </MenuItem>
      )}
      <MenuItem onClick={onRemove} sx={{ color: "error.main" }}>
        <ListItemIcon sx={{ color: "inherit" }}>
          <DeleteOutlineRounded fontSize="small" />
        </ListItemIcon>
        <ListItemText>Supprimer</ListItemText>
      </MenuItem>
    </Menu>
  )
}
