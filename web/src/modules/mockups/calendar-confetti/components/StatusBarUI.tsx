import styles from "../page.module.css"

/** Signal, Wi-Fi and battery glyphs: symbols, not copy. */
const STATUS_ICONS = "● ◒ ▰"

/** A fake phone status bar. */
export function StatusBarUI() {
  return (
    <div className={styles.statusBar} aria-hidden="true">
      <span>9:41</span>
      <span className={styles.statusIcons}>{STATUS_ICONS}</span>
    </div>
  )
}
