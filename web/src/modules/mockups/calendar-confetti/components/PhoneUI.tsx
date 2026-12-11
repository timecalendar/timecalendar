import type { ReactNode } from "react"
import type { MockPlatform, MockTheme } from "./mockTypes"
import styles from "../page.module.css"

/** A phone frame with its platform badge and caption. */
export function PhoneUI({
  children,
  label,
  platform,
  theme,
}: {
  children: ReactNode
  label: string
  platform: MockPlatform
  theme: MockTheme
}) {
  return (
    <article className={styles.mockup}>
      <div className={styles.phone} data-platform={platform} data-theme={theme}>
        <span className={styles.platformBadge}>
          {platform === "ios" ? "iOS" : "Android"}
        </span>
        {children}
      </div>
      <p>{label}</p>
    </article>
  )
}
