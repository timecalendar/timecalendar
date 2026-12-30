import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import Drawer from "@mui/material/Drawer"
import IconButton from "@mui/material/IconButton"
import List from "@mui/material/List"
import ListItem from "@mui/material/ListItem"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ButtonLink } from "@/components/RouterLink"
import { navigationItems } from "./navigationItems"

type NavbarMobileDrawerProps = {
  open: boolean
  onClose: () => void
}

export function NavbarMobileDrawer({ open, onClose }: NavbarMobileDrawerProps) {
  const { t } = useTranslation()

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          id: "mobile-menu",
          "aria-labelledby": "mobile-menu-title",
          sx: { width: "min(320px, 86vw)", p: 4 },
        },
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", mb: 4 }}
      >
        <Typography id="mobile-menu-title" variant="title" component="h2">
          {t("navigation.menu")}
        </Typography>
        <IconButton aria-label={t("navigation.closeMenu")} onClick={onClose}>
          <CloseRounded />
        </IconButton>
      </Stack>
      <Box component="nav" aria-label={t("navigation.main")}>
        <List disablePadding>
          {navigationItems.map((item) => (
            <ListItem key={item.to} disablePadding sx={{ mb: 1 }}>
              <ButtonLink
                to={item.to}
                variant="text"
                fullWidth
                size="large"
                onClick={onClose}
                activeOptions={{ exact: item.to === "/" }}
                activeProps={{
                  "aria-current": "page",
                  sx: { color: "text.primary", bgcolor: "bg.sunken" },
                }}
                sx={{ justifyContent: "flex-start" }}
              >
                {t(item.labelKey)}
              </ButtonLink>
            </ListItem>
          ))}
        </List>
      </Box>
      <ButtonLink
        to="/app"
        size="large"
        forward
        onClick={onClose}
        sx={{ mt: 4 }}
      >
        {t("navigation.openCalendar")}
      </ButtonLink>
    </Drawer>
  )
}
