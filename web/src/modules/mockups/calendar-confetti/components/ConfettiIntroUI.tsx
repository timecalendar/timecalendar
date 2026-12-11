import { useTranslation } from "react-i18next"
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
  const { t } = useTranslation("mockups")
  return (
    <header className={styles.intro}>
      <span className={styles.kicker}>{t("intro.kicker")}</span>
      <h1>{t("intro.title")}</h1>
      <p>{t("intro.description")}</p>
      <div className={styles.legend}>
        <span>
          <i className={styles.brandSwatch} />
          {t("intro.legend.brand")}
        </span>
        <span>
          <i className={styles.spectrumSwatch} />
          {t("intro.legend.spectrum")}
        </span>
        <span>
          <i className={styles.neutralSwatch} />
          {t("intro.legend.neutral")}
        </span>
      </div>
      <div className={styles.previewControls}>
        <div>
          <button
            className={theme === "light" ? styles.selectedControl : undefined}
            onClick={() => onThemeChange("light")}
          >
            {t("intro.theme.light")}
          </button>
          <button
            className={theme === "dark" ? styles.selectedControl : undefined}
            onClick={() => onThemeChange("dark")}
          >
            {t("intro.theme.dark")}
          </button>
        </div>
        <div>
          <button
            className={platform === "ios" ? styles.selectedControl : undefined}
            onClick={() => onPlatformChange("ios")}
          >
            {t("intro.platform.ios")}
          </button>
          <button
            className={
              platform === "android" ? styles.selectedControl : undefined
            }
            onClick={() => onPlatformChange("android")}
          >
            {t("intro.platform.android")}
          </button>
        </div>
      </div>
    </header>
  )
}
