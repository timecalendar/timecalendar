import KeyboardRounded from "@mui/icons-material/KeyboardRounded"
import LinkRounded from "@mui/icons-material/LinkRounded"
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import PrintRounded from "@mui/icons-material/PrintRounded"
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
import type { PublicTimetableActions } from "./publicTimetableActions"

/**
 * The header menu: the phone-only actions (open, print, copy), the keyboard
 * shortcuts on desktop, then the theme choices.
 */
export function PublicTimetableActionsMenu({
  mobile,
  onOpenInWebApp,
  onShowShortcuts,
  onPrint,
  onCopyLink,
}: Omit<PublicTimetableActions, "onSearch"> & { mobile: boolean }) {
  const { t } = useTranslation("publicCalendar")
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const closeMenu = () => setMenuAnchor(null)
  const themeMenuItems = useThemeModeMenuItems({ onSelect: closeMenu })
  const menuAction = (action: () => void) => () => {
    closeMenu()
    action()
  }
  const items = mobile
    ? [
        {
          label: t("actions.openInWebApp"),
          icon: <OpenInNewRounded fontSize="small" />,
          action: onOpenInWebApp,
        },
        {
          label: t("actions.print"),
          icon: <PrintRounded fontSize="small" />,
          action: onPrint,
        },
        {
          label: t("actions.copyLink"),
          icon: <LinkRounded fontSize="small" />,
          action: onCopyLink,
        },
      ]
    : [
        {
          label: t("actions.shortcuts"),
          icon: <KeyboardRounded fontSize="small" />,
          action: onShowShortcuts,
        },
      ]

  return (
    <>
      <Tooltip title={t("actions.menu")}>
        <IconButton
          aria-label={t("actions.menu")}
          aria-haspopup="menu"
          aria-expanded={menuAnchor !== null}
          onClick={(event) => setMenuAnchor(event.currentTarget)}
        >
          <MoreHorizRounded />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={menuAnchor}
        open={menuAnchor !== null}
        onClose={closeMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { minWidth: 210 } } }}
      >
        {items.map((item) => (
          <MenuItem key={item.label} onClick={menuAction(item.action)}>
            <ListItemIcon>{item.icon}</ListItemIcon>
            <ListItemText>{item.label}</ListItemText>
          </MenuItem>
        ))}
        <Divider sx={{ my: 0.5 }} />
        {themeMenuItems}
      </Menu>
    </>
  )
}
