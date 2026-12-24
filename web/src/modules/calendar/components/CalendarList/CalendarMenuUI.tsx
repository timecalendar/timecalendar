import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DriveFileRenameOutlineRounded from "@mui/icons-material/DriveFileRenameOutlineRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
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
  onRemove: () => void
}

/** A calendar's actions: rename, colour and remove. */
export function CalendarMenuUI({
  anchor,
  open,
  onClose,
  onRename,
  onRecolor,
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
      <MenuItem onClick={onRemove} sx={{ color: "error.main" }}>
        <ListItemIcon sx={{ color: "inherit" }}>
          <DeleteOutlineRounded fontSize="small" />
        </ListItemIcon>
        <ListItemText>{t("calendarList.menu.remove")}</ListItemText>
      </MenuItem>
    </Menu>
  )
}
