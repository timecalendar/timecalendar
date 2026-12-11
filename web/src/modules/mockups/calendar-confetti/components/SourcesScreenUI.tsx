import { Check, Plus } from "./mockIcons"
import type { ScreenUIProps } from "./mockTypes"
import { PhoneUI } from "./PhoneUI"
import { StatusBarUI } from "./StatusBarUI"
import { TabBarUI } from "./TabBarUI"
import { CalendarMarkUI } from "./CalendarMarkUI"
import styles from "../page.module.css"

/** The calendar sources screen mock. */
export function SourcesScreenUI({ platform, theme }: ScreenUIProps) {
  const sources = [
    {
      title: "Master Interaction",
      subtitle: "12 calendriers",
      color: "violet",
    },
    { title: "Cours communs", subtitle: "8 calendriers", color: "blue" },
    { title: "Personnel", subtitle: "3 événements", color: "coral" },
  ]
  return (
    <PhoneUI
      label="Sources · color identifies content, pink identifies actions"
      platform={platform}
      theme={theme}
    >
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.pageHeader}>
          <div>
            <p className={styles.eyebrow}>MES DONNÉES</p>
            <h2>Calendriers</h2>
          </div>
          <button className={styles.textButton}>Modifier</button>
        </header>

        <section className={styles.sourceSummary}>
          <CalendarMarkUI />
          <div>
            <strong>23 calendriers synchronisés</strong>
            <span>Mis à jour il y a 2 min</span>
          </div>
          <Check size={18} />
        </section>

        <h3 className={styles.listTitle}>Sources actives</h3>
        <div className={styles.sourceList}>
          {sources.map((source) => (
            <div className={styles.sourceRow} key={source.title}>
              <i className={`${styles.sourceDot} ${styles[source.color]}`} />
              <div>
                <strong>{source.title}</strong>
                <span>{source.subtitle}</span>
              </div>
              <span className={styles.nativeSwitch}>
                <i />
              </span>
            </div>
          ))}
        </div>

        <button className={styles.outlineButton}>
          <Plus size={18} /> Ajouter un calendrier
        </button>
        <p className={styles.helper}>
          Les couleurs servent à reconnaître vos calendriers. Les interrupteurs
          restent natifs et utilisent la couleur de marque.
        </p>
      </main>
      <TabBarUI active="settings" />
    </PhoneUI>
  )
}
