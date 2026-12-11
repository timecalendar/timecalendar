import { fireEvent, render, screen } from "@testing-library/react-native"
import { router } from "expo-router"

import type { EffectiveSubject } from "@/features/subject-customization/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"

import { EventSubjectSection } from "./event-subject-section"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

const base: EffectiveSubject = {
  key: "inf3042_gr2_td_s1",
  title: "INF3042_GR2_TD_S1",
  color: "#E53935",
  emoji: undefined,
  note: undefined,
  isCustomized: false,
  originalTitle: "INF3042_GR2_TD_S1",
}

beforeEach(async () => {
  await i18n.changeLanguage("en")
  jest.clearAllMocks()
})

describe.each(["ios", "android"] as const)(
  "EventSubjectSection on %s",
  (platform) => {
    usePlatform(platform)

    it("invites to customize an untouched course and opens its editor", async () => {
      await render(<EventSubjectSection subject={base} />)
      expect(screen.getByText("Subject")).toBeOnTheScreen()
      expect(screen.getByText("Customize this subject")).toBeOnTheScreen()
      expect(screen.getByText("INF3042_GR2_TD_S1")).toBeOnTheScreen()
      await fireEvent.press(screen.getByTestId("event-subject-row"))
      expect(router.push).toHaveBeenCalledWith({
        pathname: "/subject-editor",
        params: { key: "inf3042_gr2_td_s1" },
      })
    })

    it("shows the effective name, the muted code and the note", async () => {
      await render(
        <EventSubjectSection
          subject={{
            ...base,
            title: "Algorithmique",
            color: "#1565C0",
            emoji: "💻",
            note: "Bât. Nautibus, apporter PC",
            isCustomized: true,
          }}
        />,
      )
      expect(screen.getByText("💻 Algorithmique")).toBeOnTheScreen()
      expect(screen.getByText("INF3042_GR2_TD_S1")).toBeOnTheScreen()
      expect(screen.getByText("Bât. Nautibus, apporter PC")).toBeOnTheScreen()
    })

    it("omits the code when only the color is customized", async () => {
      await render(
        <EventSubjectSection subject={{ ...base, isCustomized: true }} />,
      )
      expect(screen.getAllByText("INF3042_GR2_TD_S1")).toHaveLength(1)
    })
  },
)
