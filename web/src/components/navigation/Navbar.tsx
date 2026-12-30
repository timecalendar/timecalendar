import MenuRounded from "@mui/icons-material/MenuRounded"
import AppBar from "@mui/material/AppBar"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Toolbar from "@mui/material/Toolbar"
import { Link } from "@tanstack/react-router"
import { lazy, Suspense, useState } from "react"
import { useTranslation } from "react-i18next"
import { BrandMark } from "@timecalendar/design/components"
import { ButtonLink } from "@/components/RouterLink"
import { navigationItems } from "./navigationItems"

const NavbarMobileDrawer = lazy(() =>
  import("./NavbarMobileDrawer").then((m) => ({
    default: m.NavbarMobileDrawer,
  })),
)

type NavbarProps = {
  /** Sits on the page's hero: no bottom border. */
  transparent?: boolean
}

export function Navbar({ transparent = false }: NavbarProps) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [drawerMounted, setDrawerMounted] = useState(false)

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
              onClick={() => {
                setDrawerMounted(true)
                setMenuOpen(true)
              }}
              sx={{ display: { md: "none" } }}
            >
              <MenuRounded />
            </IconButton>
          </Stack>
        </Toolbar>
      </Container>

      {drawerMounted && (
        <Suspense fallback={null}>
          <NavbarMobileDrawer
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
          />
        </Suspense>
      )}
    </AppBar>
  )
}
