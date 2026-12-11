import { useState } from "react"
import styles from "../page.module.css"
import { AgendaScreenUI } from "./AgendaScreenUI"
import { ConfettiIntroUI } from "./ConfettiIntroUI"
import { ConfettiRulesUI } from "./ConfettiRulesUI"
import { EventDetailsScreenUI } from "./EventDetailsScreenUI"
import { HomeScreenUI } from "./HomeScreenUI"
import type { MockPlatform, MockTheme } from "./mockTypes"
import { SourcesScreenUI } from "./SourcesScreenUI"

/** The Calendar Confetti exploration: four mock screens with preview switches. */
export function CalendarConfettiMockups() {
  const [theme, setTheme] = useState<MockTheme>("light")
  const [platform, setPlatform] = useState<MockPlatform>("ios")

  return (
    <main className={styles.canvas}>
      <ConfettiIntroUI
        theme={theme}
        platform={platform}
        onThemeChange={setTheme}
        onPlatformChange={setPlatform}
      />

      <section className={styles.gallery}>
        <HomeScreenUI platform={platform} theme={theme} />
        <AgendaScreenUI platform={platform} theme={theme} />
        <EventDetailsScreenUI platform={platform} theme={theme} />
        <SourcesScreenUI platform={platform} theme={theme} />
      </section>

      <ConfettiRulesUI />
    </main>
  )
}
