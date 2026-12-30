import MenuRounded from "@mui/icons-material/MenuRounded"
import AppBar from "@mui/material/AppBar"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Toolbar from "@mui/material/Toolbar"
import { Link } from "@tanstack/react-router"
import { type ComponentType, useEffect, useRef, useState } from "react"
import { ErrorBoundary } from "react-error-boundary"
import { useTranslation } from "react-i18next"
import { BrandMark } from "@timecalendar/design/components"
import { ButtonLink } from "@/components/RouterLink"
import { navigationItems } from "./navigationItems"

type NavbarMobileDrawerProps = {
  open: boolean
  onClose: () => void
}

type DrawerComponent = ComponentType<NavbarMobileDrawerProps>
type DrawerModule = { NavbarMobileDrawer: DrawerComponent }

const defaultLoadDrawer = (): Promise<DrawerModule> =>
  import("./NavbarMobileDrawer")

let cachedDrawer: DrawerComponent | null = null
let pendingDrawer: Promise<DrawerComponent | null> | null = null

const loadDefaultDrawer = (): Promise<DrawerComponent | null> => {
  if (cachedDrawer) return Promise.resolve(cachedDrawer)
  pendingDrawer ??= defaultLoadDrawer()
    .then((m) => {
      cachedDrawer = m.NavbarMobileDrawer
      return cachedDrawer
    })
    .catch(() => null)
    .finally(() => {
      pendingDrawer = null
    })
  return pendingDrawer
}

type NavbarProps = {
  /** Sits on the page's hero: no bottom border. */
  transparent?: boolean
  /** Overrides the dynamic mobile drawer loader (tests). */
  loadMobileDrawer?: () => Promise<DrawerModule>
}

export function Navbar({ transparent = false, loadMobileDrawer }: NavbarProps) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [drawerAttempt, setDrawerAttempt] = useState(0)
  const [Drawer, setDrawer] = useState<DrawerComponent | null>(() =>
    loadMobileDrawer ? null : cachedDrawer,
  )
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const openMenu = () => {
    setDrawerAttempt((n) => n + 1)
    if (Drawer) {
      setMenuOpen(true)
      return
    }
    setMenuOpen(true)
    const task = loadMobileDrawer
      ? loadMobileDrawer()
          .then((m) => m.NavbarMobileDrawer)
          .catch(() => null)
      : loadDefaultDrawer()
    void task.then((loaded) => {
      if (!mountedRef.current) return
      if (loaded) {
        setDrawer(() => loaded)
      } else {
        setMenuOpen(false)
      }
    })
  }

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
              onClick={openMenu}
              sx={{ display: { md: "none" } }}
            >
              <MenuRounded />
            </IconButton>
          </Stack>
        </Toolbar>
      </Container>

      {Drawer && (
        <ErrorBoundary
          resetKeys={[drawerAttempt]}
          fallback={null}
          onError={() => setMenuOpen(false)}
        >
          <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} />
        </ErrorBoundary>
      )}
    </AppBar>
  )
}
