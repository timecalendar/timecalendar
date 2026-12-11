import styles from "../page.module.css"

/** The four-tile calendar mark of the mock header. */
export function CalendarMarkUI() {
  return (
    <div className={styles.calendarMark} aria-hidden="true">
      <span className={`${styles.markTile} ${styles.blue}`} />
      <span className={`${styles.markTile} ${styles.violet}`} />
      <span className={`${styles.markTile} ${styles.coral}`} />
      <span className={`${styles.markTile} ${styles.green}`} />
    </div>
  )
}
