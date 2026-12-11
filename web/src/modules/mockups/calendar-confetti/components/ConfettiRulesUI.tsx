import styles from "../page.module.css"

/** The colour rules of the exploration. */
export function ConfettiRulesUI() {
  return (
    <footer className={styles.rules}>
      <div>
        <strong>Dot</strong>
        <span>Identity</span>
      </div>
      <div>
        <strong>Edge</strong>
        <span>Association</span>
      </div>
      <div>
        <strong>Wash</strong>
        <span>Context</span>
      </div>
      <div>
        <strong>Block</strong>
        <span>Calendar content</span>
      </div>
      <div>
        <strong>Pink</strong>
        <span>Brand and action</span>
      </div>
    </footer>
  )
}
