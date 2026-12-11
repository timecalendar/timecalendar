import { useTranslation } from "react-i18next"
import { Bell, Plus } from "./mockIcons"
import type { ScreenUIProps } from "./mockTypes"
import { PhoneUI } from "./PhoneUI"
import { StatusBarUI } from "./StatusBarUI"
import { TabBarUI } from "./TabBarUI"
import { CalendarMarkUI } from "./CalendarMarkUI"
import { mockEvents } from "./mockEvents"
import styles from "../page.module.css"

/** The home screen mock. */
export function HomeScreenUI({ platform, theme }: ScreenUIProps) {
  const { t } = useTranslation("mockups")
  return (
    <PhoneUI label={t("home.label")} platform={platform} theme={theme}>
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.brandRow}>
          <div className={styles.brandLockup}>
            <CalendarMarkUI />
            <span>{t("home.brand")}</span>
          </div>
          <button
            className={styles.iconButton}
            aria-label={t("home.notifications")}
          >
            {platform === "ios" ? <Plus size={20} /> : <Bell size={20} />}
          </button>
        </header>

        <section className={styles.hero}>
          <div className={styles.logoMosaic} aria-hidden="true">
            <i className={styles.mosaicBlue} />
            <i className={styles.mosaicViolet} />
            <i className={styles.mosaicGreen} />
            <i className={styles.mosaicYellow} />
          </div>
          <p className={styles.eyebrow}>{t("home.date")}</p>
          <h2>{t("home.greeting")}</h2>
          <p>{t("home.summary")}</p>
          <div className={styles.daySummary}>
            <span className={styles.eventDots} aria-hidden="true">
              <i className={styles.blue} />
              <i className={styles.violet} />
              <i className={styles.coral} />
            </span>
            <strong>{t("home.today")}</strong>
          </div>
        </section>

        <div className={styles.sectionHeading}>
          <h3>{t("home.upNext")}</h3>
          <span>{t("home.seeAll")}</span>
        </div>
        <div className={styles.cardScroller}>
          {mockEvents.slice(0, 2).map((event) => (
            <div
              className={`${styles.eventCard} ${styles[event.color]}`}
              key={event.key}
            >
              <span className={styles.cardTime}>
                {event.meta.split(" · ")[0]}
              </span>
              <strong>{t(`events.${event.key}`)}</strong>
              <span>{event.meta.split(" · ")[1]}</span>
            </div>
          ))}
        </div>

        <div className={styles.sectionHeading}>
          <h3>{t("home.todayHeading")}</h3>
          {platform === "ios" && (
            <span className={styles.textButton}>{t("home.edit")}</span>
          )}
        </div>
        <div className={styles.miniTimeline}>
          <span>08:00</span>
          <i />
          <span>09:00</span>
          <div className={`${styles.timelineEvent} ${styles.blue}`}>
            {t("events.algorithms")}
          </div>
          <span>10:00</span>
          <i />
          <span>11:00</span>
          <div className={`${styles.timelineEvent} ${styles.violet}`}>
            {t("events.interfaceDesign")}
          </div>
        </div>
      </main>
      {platform === "android" && (
        <button className={styles.floatingButton}>
          <Plus size={22} />
        </button>
      )}
      <TabBarUI active="home" />
    </PhoneUI>
  )
}
