import styles from "../page.module.css"
import type { MockPlatform, MockTheme } from "./mockTypes"

export type ConfettiIntroUIProps = {
  theme: MockTheme
  platform: MockPlatform
  onThemeChange: (theme: MockTheme) => void
  onPlatformChange: (platform: MockPlatform) => void
}

/** The exploration's title, colour legend and preview switches. */
export function ConfettiIntroUI({
  theme,
  platform,
  onThemeChange,
  onPlatformChange,
}: ConfettiIntroUIProps) {
  return (
    <header className={styles.intro}>
      <span className={styles.kicker}>TIMECALENDAR · VISUAL EXPLORATION</span>
      <h1>Calendar Confetti</h1>
      <p>
        Pink says “TimeCalendar.” The spectrum says “your day.” Native surfaces
        keep both of them calm.
      </p>
      <div className={styles.legend}>
        <span>
          <i className={styles.brandSwatch} />
          Brand & actions
        </span>
        <span>
          <i className={styles.spectrumSwatch} />
          Events & context
        </span>
        <span>
          <i className={styles.neutralSwatch} />
          Native surfaces
        </span>
      </div>
      <div className={styles.previewControls}>
        <div>
          <button
            className={theme === "light" ? styles.selectedControl : undefined}
            onClick={() => onThemeChange("light")}
          >
            Light
          </button>
          <button
            className={theme === "dark" ? styles.selectedControl : undefined}
            onClick={() => onThemeChange("dark")}
          >
            Dark
          </button>
        </div>
        <div>
          <button
            className={platform === "ios" ? styles.selectedControl : undefined}
            onClick={() => onPlatformChange("ios")}
          >
            iOS
          </button>
          <button
            className={
              platform === "android" ? styles.selectedControl : undefined
            }
            onClick={() => onPlatformChange("android")}
          >
            Android
          </button>
        </div>
      </div>
    </header>
  )
}
