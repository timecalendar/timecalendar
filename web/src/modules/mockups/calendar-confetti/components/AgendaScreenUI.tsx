import { useTranslation } from "react-i18next"
import { ChevronRight, MapPin, Plus, SlidersHorizontal } from "./mockIcons"
import type { ScreenUIProps } from "./mockTypes"
import { PhoneUI } from "./PhoneUI"
import { StatusBarUI } from "./StatusBarUI"
import { TabBarUI } from "./TabBarUI"
import { mockEvents } from "./mockEvents"
import styles from "../page.module.css"

/** The mock weather: a temperature and a glyph, not copy. */
const MOCK_WEATHER = "22° ☀"

/** The agenda screen mock. */
export function AgendaScreenUI({ platform, theme }: ScreenUIProps) {
  const { t } = useTranslation("mockups")
  const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const
  return (
    <PhoneUI label={t("agenda.label")} platform={platform} theme={theme}>
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.pageHeader}>
          <div>
            <p className={styles.eyebrow}>{t("agenda.month")}</p>
            <h2>{t("agenda.title")}</h2>
          </div>
          <button
            className={styles.iconButton}
            aria-label={t("agenda.options")}
          >
            {platform === "ios" ? (
              <Plus size={20} />
            ) : (
              <SlidersHorizontal size={20} />
            )}
          </button>
        </header>

        <div className={styles.weekStrip}>
          {days.map((day, index) => (
            <div className={index === 3 ? styles.today : undefined} key={day}>
              <span>{t(`agenda.days.${day}`)}</span>
              <strong>{index + 3}</strong>
              {index === 3 && <i />}
            </div>
          ))}
        </div>

        <div className={styles.agendaHeading}>
          <div>
            <strong>{t("agenda.day")}</strong>
            <span>{t("agenda.events")}</span>
          </div>
          <span className={styles.weather}>{MOCK_WEATHER}</span>
        </div>

        <div className={styles.agendaList}>
          {mockEvents.map((event) => (
            <div className={styles.agendaRow} key={event.key}>
              <span className={styles.agendaTime}>
                {event.meta.split("–")[0]}
              </span>
              <i className={`${styles.sourceDot} ${styles[event.color]}`} />
              <div>
                <strong>{t(`events.${event.key}`)}</strong>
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
            aria-label={t("agenda.add")}
          >
            <Plus size={22} />
          </button>
        )}
      </main>
      <TabBarUI active="calendar" />
    </PhoneUI>
  )
}
