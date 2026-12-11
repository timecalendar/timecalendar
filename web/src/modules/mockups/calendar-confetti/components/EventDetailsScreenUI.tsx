import { useTranslation } from "react-i18next"
import {
  CalendarDays,
  Check,
  ChevronLeft,
  Clock3,
  MapPin,
  MoreHorizontal,
  Sparkles,
} from "./mockIcons"
import type { ScreenUIProps } from "./mockTypes"
import { PhoneUI } from "./PhoneUI"
import { StatusBarUI } from "./StatusBarUI"
import styles from "../page.module.css"

/** The mock course's time range, as data rather than copy. */
const MOCK_TIME_RANGE = "10:15 – 11:45"

/** The event details screen mock. */
export function EventDetailsScreenUI({ platform, theme }: ScreenUIProps) {
  const { t } = useTranslation("mockups")
  return (
    <PhoneUI label={t("details.label")} platform={platform} theme={theme}>
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.compactNav}>
          <button>
            <ChevronLeft size={22} />
            {t("details.back")}
          </button>
          <button className={styles.iconButton} aria-label={t("details.more")}>
            <MoreHorizontal size={21} />
          </button>
        </header>

        <section className={`${styles.detailHero} ${styles.violet}`}>
          <span className={styles.detailLabel}>
            <Sparkles size={14} /> {t("details.next")}
          </span>
          <h2>{t("events.interfaceDesign")}</h2>
          <p>{t("details.description")}</p>
        </section>

        <section className={styles.detailGroup}>
          <div className={styles.detailRow}>
            <span className={`${styles.detailIcon} ${styles.violet}`}>
              <Clock3 size={18} />
            </span>
            <div>
              <span>{t("details.time")}</span>
              <strong>{MOCK_TIME_RANGE}</strong>
            </div>
          </div>
          <div className={styles.detailRow}>
            <span className={`${styles.detailIcon} ${styles.violet}`}>
              <MapPin size={18} />
            </span>
            <div>
              <span>{t("details.place")}</span>
              <strong>{t("details.placeValue")}</strong>
            </div>
          </div>
          <div className={styles.detailRow}>
            <span className={`${styles.detailIcon} ${styles.violet}`}>
              <CalendarDays size={18} />
            </span>
            <div>
              <span>{t("details.calendar")}</span>
              <strong>{t("details.calendarValue")}</strong>
            </div>
          </div>
        </section>

        <section className={styles.noteCard}>
          <div>
            <Check size={16} />
            <strong>{t("details.prepare")}</strong>
          </div>
          <p>{t("details.prepareNote")}</p>
        </section>
        <button className={styles.primaryButton}>{t("details.edit")}</button>
      </main>
      <div className={styles.homeIndicator} />
    </PhoneUI>
  )
}
