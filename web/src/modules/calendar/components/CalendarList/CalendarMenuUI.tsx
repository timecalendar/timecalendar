import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DriveFileRenameOutlineRounded from "@mui/icons-material/DriveFileRenameOutlineRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import TagRounded from "@mui/icons-material/TagRounded"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import { useTranslation } from "react-i18next"

export type CalendarMenuUIProps = {
  anchor: HTMLElement | null
  open: boolean
  onClose: () => void
  onRename: () => void
  onRecolor: () => void
  /** Absent when the server's id of the calendar is not known. */
  onShowId?: () => void
  onRemove: () => void
}

/** A calendar's actions: rename, colour, identifier and remove. */
export function CalendarMenuUI({
  anchor,
  open,
  onClose,
  onRename,
  onRecolor,
  onShowId,
  onRemove,
}: CalendarMenuUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Menu anchorEl={anchor} open={open} onClose={onClose}>
      <MenuItem onClick={onRename}>
        <ListItemIcon>
          <DriveFileRenameOutlineRounded fontSize="small" />
        </ListItemIcon>
        <ListItemText>{t("calendarList.menu.rename")}</ListItemText>
      </MenuItem>
      <MenuItem onClick={onRecolor}>
        <ListItemIcon>
          <PaletteOutlined fontSize="small" />
        </ListItemIcon>
        <ListItemText>{t("calendarList.menu.color")}</ListItemText>
      </MenuItem>
      {onShowId && (
        <MenuItem onClick={onShowId}>
          <ListItemIcon>
            <TagRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>{t("calendarList.menu.id")}</ListItemText>
        </MenuItem>
      )}
      <MenuItem onClick={onRemove} sx={{ color: "error.main" }}>
        <ListItemIcon sx={{ color: "inherit" }}>
          <DeleteOutlineRounded fontSize="small" />
        </ListItemIcon>
        <ListItemText>{t("calendarList.menu.remove")}</ListItemText>
      </MenuItem>
    </Menu>
  )
}
