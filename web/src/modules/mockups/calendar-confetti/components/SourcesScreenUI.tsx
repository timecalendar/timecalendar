import { useTranslation } from "react-i18next"
import { Check, Plus } from "./mockIcons"
import type { ScreenUIProps } from "./mockTypes"
import { PhoneUI } from "./PhoneUI"
import { StatusBarUI } from "./StatusBarUI"
import { TabBarUI } from "./TabBarUI"
import { CalendarMarkUI } from "./CalendarMarkUI"
import styles from "../page.module.css"

/** The calendar sources screen mock. */
export function SourcesScreenUI({ platform, theme }: ScreenUIProps) {
  const { t } = useTranslation("mockups")
  const sources = [
    { key: "master", color: "violet" },
    { key: "shared", color: "blue" },
    { key: "personal", color: "coral" },
  ] as const
  return (
    <PhoneUI label={t("sources.label")} platform={platform} theme={theme}>
      <StatusBarUI />
      <main className={styles.screen}>
        <header className={styles.pageHeader}>
          <div>
            <p className={styles.eyebrow}>{t("sources.eyebrow")}</p>
            <h2>{t("sources.title")}</h2>
          </div>
          <button className={styles.textButton}>{t("sources.edit")}</button>
        </header>

        <section className={styles.sourceSummary}>
          <CalendarMarkUI />
          <div>
            <strong>{t("sources.synced")}</strong>
            <span>{t("sources.updated")}</span>
          </div>
          <Check size={18} />
        </section>

        <h3 className={styles.listTitle}>{t("sources.active")}</h3>
        <div className={styles.sourceList}>
          {sources.map((source) => (
            <div className={styles.sourceRow} key={source.key}>
              <i className={`${styles.sourceDot} ${styles[source.color]}`} />
              <div>
                <strong>{t(`sources.items.${source.key}.title`)}</strong>
                <span>{t(`sources.items.${source.key}.subtitle`)}</span>
              </div>
              <span className={styles.nativeSwitch}>
                <i />
              </span>
            </div>
          ))}
        </div>

        <button className={styles.outlineButton}>
          <Plus size={18} /> {t("sources.add")}
        </button>
        <p className={styles.helper}>{t("sources.helper")}</p>
      </main>
      <TabBarUI active="settings" />
    </PhoneUI>
  )
}
