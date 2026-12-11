import { useTranslation } from "react-i18next"
import styles from "../page.module.css"

const RULES = ["dot", "edge", "wash", "block", "pink"] as const

/** The colour rules of the exploration. */
export function ConfettiRulesUI() {
  const { t } = useTranslation("mockups")
  return (
    <footer className={styles.rules}>
      {RULES.map((rule) => (
        <div key={rule}>
          <strong>{t(`rules.${rule}.name`)}</strong>
          <span>{t(`rules.${rule}.role`)}</span>
        </div>
      ))}
    </footer>
  )
}
