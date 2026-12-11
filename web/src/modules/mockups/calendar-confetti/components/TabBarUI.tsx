import { useTranslation } from "react-i18next"
import { CalendarDays, Home, Settings } from "./mockIcons"
import styles from "../page.module.css"

/** The mock app's bottom tab bar. */
export function TabBarUI({
  active,
}: {
  active: "home" | "calendar" | "settings"
}) {
  const { t } = useTranslation("mockups")
  return (
    <nav className={styles.tabBar} aria-label={t("tabs.label")}>
      <span className={active === "home" ? styles.activeTab : undefined}>
        <Home size={20} strokeWidth={active === "home" ? 2.6 : 2} />
        {t("tabs.home")}
      </span>
      <span className={active === "calendar" ? styles.activeTab : undefined}>
        <CalendarDays size={20} strokeWidth={active === "calendar" ? 2.6 : 2} />
        {t("tabs.calendar")}
      </span>
      <span className={active === "settings" ? styles.activeTab : undefined}>
        <Settings size={20} strokeWidth={active === "settings" ? 2.6 : 2} />
        {t("tabs.settings")}
      </span>
    </nav>
  )
}
