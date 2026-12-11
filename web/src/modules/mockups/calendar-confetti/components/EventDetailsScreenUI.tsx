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

/** The event details screen mock. */
export function EventDetailsScreenUI({ platform, theme }: ScreenUIProps) {
  return (
    <PhoneUI
      label="Event details · one contextual pastel, never a rainbow"
      platform={platform}
      theme={theme}
    >
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.compactNav}>
          <button>
            <ChevronLeft size={22} />
            Calendrier
          </button>
          <button className={styles.iconButton} aria-label="More options">
            <MoreHorizontal size={21} />
          </button>
        </header>

        <section className={`${styles.detailHero} ${styles.violet}`}>
          <span className={styles.detailLabel}>
            <Sparkles size={14} /> PROCHAIN COURS
          </span>
          <h2>Design d’interface</h2>
          <p>
            Une couleur douce donne le contexte. Le texte reste neutre et
            lisible.
          </p>
        </section>

        <section className={styles.detailGroup}>
          <div className={styles.detailRow}>
            <span className={`${styles.detailIcon} ${styles.violet}`}>
              <Clock3 size={18} />
            </span>
            <div>
              <span>Horaire</span>
              <strong>10:15 – 11:45</strong>
            </div>
          </div>
          <div className={styles.detailRow}>
            <span className={`${styles.detailIcon} ${styles.violet}`}>
              <MapPin size={18} />
            </span>
            <div>
              <span>Lieu</span>
              <strong>Studio 3 · Bâtiment Création</strong>
            </div>
          </div>
          <div className={styles.detailRow}>
            <span className={`${styles.detailIcon} ${styles.violet}`}>
              <CalendarDays size={18} />
            </span>
            <div>
              <span>Calendrier</span>
              <strong>Master Interaction</strong>
            </div>
          </div>
        </section>

        <section className={styles.noteCard}>
          <div>
            <Check size={16} />
            <strong>À préparer</strong>
          </div>
          <p>Apporter les premiers wireframes et les retours utilisateurs.</p>
        </section>
        <button className={styles.primaryButton}>Modifier l’événement</button>
      </main>
      <div className={styles.homeIndicator} />
    </PhoneUI>
  )
}
