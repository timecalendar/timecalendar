import { ChevronRight, MapPin, Plus, SlidersHorizontal } from "./mockIcons"
import type { ScreenUIProps } from "./mockTypes"
import { PhoneUI } from "./PhoneUI"
import { StatusBarUI } from "./StatusBarUI"
import { TabBarUI } from "./TabBarUI"
import { mockEvents } from "./mockEvents"
import styles from "../page.module.css"

/** The agenda screen mock. */
export function AgendaScreenUI({ platform, theme }: ScreenUIProps) {
  const days = ["L", "M", "M", "J", "V", "S", "D"]
  return (
    <PhoneUI
      label="Agenda · native action placement changes by platform"
      platform={platform}
      theme={theme}
    >
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.pageHeader}>
          <div>
            <p className={styles.eyebrow}>AOÛT 2026</p>
            <h2>Calendrier</h2>
          </div>
          <button className={styles.iconButton} aria-label="Calendar options">
            {platform === "ios" ? (
              <Plus size={20} />
            ) : (
              <SlidersHorizontal size={20} />
            )}
          </button>
        </header>

        <div className={styles.weekStrip}>
          {days.map((day, index) => (
            <div
              className={index === 3 ? styles.today : undefined}
              key={`${day}-${index}`}
            >
              <span>{day}</span>
              <strong>{index + 3}</strong>
              {index === 3 && <i />}
            </div>
          ))}
        </div>

        <div className={styles.agendaHeading}>
          <div>
            <strong>Jeudi 6</strong>
            <span>3 événements</span>
          </div>
          <span className={styles.weather}>22° ☀</span>
        </div>

        <div className={styles.agendaList}>
          {mockEvents.map((event) => (
            <div className={styles.agendaRow} key={event.name}>
              <span className={styles.agendaTime}>
                {event.meta.split("–")[0]}
              </span>
              <i className={`${styles.sourceDot} ${styles[event.color]}`} />
              <div>
                <strong>{event.name}</strong>
                <span>
                  <MapPin size={13} /> {event.meta.split(" · ")[1]}
                </span>
              </div>
              <ChevronRight size={17} />
            </div>
          ))}
        </div>

        {platform === "android" && (
          <button
            className={styles.floatingButton}
            aria-label="Ajouter un événement"
          >
            <Plus size={22} />
          </button>
        )}
      </main>
      <TabBarUI active="calendar" />
    </PhoneUI>
  )
}
