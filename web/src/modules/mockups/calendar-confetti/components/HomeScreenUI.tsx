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
  return (
    <PhoneUI
      label="Home · pastel event surfaces, without decorative borders"
      platform={platform}
      theme={theme}
    >
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.brandRow}>
          <div className={styles.brandLockup}>
            <CalendarMarkUI />
            <span>TimeCalendar</span>
          </div>
          <button className={styles.iconButton} aria-label="Notifications">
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
          <p className={styles.eyebrow}>JEUDI 6 AOÛT</p>
          <h2>Bonjour Camille</h2>
          <p>Une journée bien remplie, mais tout est sous contrôle.</p>
          <div className={styles.daySummary}>
            <span className={styles.eventDots} aria-hidden="true">
              <i className={styles.blue} />
              <i className={styles.violet} />
              <i className={styles.coral} />
            </span>
            <strong>3 cours aujourd’hui</strong>
          </div>
        </section>

        <div className={styles.sectionHeading}>
          <h3>À suivre</h3>
          <span>Tout voir</span>
        </div>
        <div className={styles.cardScroller}>
          {mockEvents.slice(0, 2).map((event) => (
            <div
              className={`${styles.eventCard} ${styles[event.color]}`}
              key={event.name}
            >
              <span className={styles.cardTime}>
                {event.meta.split(" · ")[0]}
              </span>
              <strong>{event.name}</strong>
              <span>{event.meta.split(" · ")[1]}</span>
            </div>
          ))}
        </div>

        <div className={styles.sectionHeading}>
          <h3>Aujourd’hui</h3>
          {platform === "ios" && (
            <span className={styles.textButton}>Modifier</span>
          )}
        </div>
        <div className={styles.miniTimeline}>
          <span>08:00</span>
          <i />
          <span>09:00</span>
          <div className={`${styles.timelineEvent} ${styles.blue}`}>
            Algorithmique
          </div>
          <span>10:00</span>
          <i />
          <span>11:00</span>
          <div className={`${styles.timelineEvent} ${styles.violet}`}>
            Design d’interface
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
