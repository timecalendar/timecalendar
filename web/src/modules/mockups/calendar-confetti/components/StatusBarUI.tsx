import styles from "../page.module.css"

/** A fake phone status bar. */
export function StatusBarUI() {
  return (
    <div className={styles.statusBar} aria-hidden="true">
      <span>9:41</span>
      <span className={styles.statusIcons}>● ◒ ▰</span>
    </div>
  )
}
