import { CalendarDays, Home, Settings } from "./mockIcons"
import styles from "../page.module.css"

/** The mock app's bottom tab bar. */
export function TabBarUI({
  active,
}: {
  active: "home" | "calendar" | "settings"
}) {
  return (
    <nav className={styles.tabBar} aria-label="Mock mobile navigation">
      <span className={active === "home" ? styles.activeTab : undefined}>
        <Home size={20} strokeWidth={active === "home" ? 2.6 : 2} />
        Accueil
      </span>
      <span className={active === "calendar" ? styles.activeTab : undefined}>
        <CalendarDays size={20} strokeWidth={active === "calendar" ? 2.6 : 2} />
        Calendrier
      </span>
      <span className={active === "settings" ? styles.activeTab : undefined}>
        <Settings size={20} strokeWidth={active === "settings" ? 2.6 : 2} />
        Réglages
      </span>
    </nav>
  )
}
