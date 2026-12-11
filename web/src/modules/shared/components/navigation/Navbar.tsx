import CloseRounded from "@mui/icons-material/CloseRounded"
import MenuRounded from "@mui/icons-material/MenuRounded"
import AppBar from "@mui/material/AppBar"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Drawer from "@mui/material/Drawer"
import IconButton from "@mui/material/IconButton"
import List from "@mui/material/List"
import ListItem from "@mui/material/ListItem"
import Stack from "@mui/material/Stack"
import Toolbar from "@mui/material/Toolbar"
import Typography from "@mui/material/Typography"
import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { BrandMark, ThemeModeToggle } from "@/design/components"
import { ButtonLink } from "@/modules/shared/components/RouterLink"
import { navigationItems } from "./navigationItems"

type NavbarProps = {
  /** Sits on the page's hero: no bottom border. */
  transparent?: boolean
}

export function Navbar({ transparent = false }: NavbarProps) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <AppBar
      position="sticky"
      sx={[
        {
          top: 0,
          backgroundColor: "background.default",
        },
        transparent && { borderBottomColor: "transparent" },
      ]}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ minHeight: { xs: 64, md: 76 }, gap: 4 }}>
          <Box
            component={Link}
            to="/"
            aria-label={t("navigation.homeLink")}
            sx={{
              display: "inline-flex",
              textDecoration: "none",
              borderRadius: "8px",
              mr: "auto",
            }}
          >
            <BrandMark size="md" />
          </Box>

          <Stack
            component="nav"
            aria-label={t("navigation.main")}
            direction="row"
            spacing={1}
            sx={{ display: { xs: "none", md: "flex" }, alignItems: "center" }}
          >
            {navigationItems.map((item) => (
              <ButtonLink
                key={item.to}
                to={item.to}
                variant="text"
                activeOptions={{ exact: item.to === "/" }}
                activeProps={{
                  "aria-current": "page",
                  sx: { color: "text.primary" },
                }}
              >
                {t(item.labelKey)}
              </ButtonLink>
            ))}
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <ThemeModeToggle />
            <ButtonLink
              to="/app"
              size="small"
              sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
              {t("navigation.openCalendar")}
            </ButtonLink>
            <IconButton
              aria-label={t("navigation.openMenu")}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen(true)}
              sx={{ display: { md: "none" } }}
            >
              <MenuRounded />
            </IconButton>
          </Stack>
        </Toolbar>
      </Container>

      <Drawer
        anchor="right"
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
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
          <IconButton
            aria-label={t("navigation.closeMenu")}
            onClick={() => setMenuOpen(false)}
          >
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
                  onClick={() => setMenuOpen(false)}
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
          onClick={() => setMenuOpen(false)}
          sx={{ mt: 4 }}
        >
          {t("navigation.openCalendar")}
        </ButtonLink>
      </Drawer>
    </AppBar>
  )
}
