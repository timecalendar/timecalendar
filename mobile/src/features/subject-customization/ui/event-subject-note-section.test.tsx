import { fireEvent, render, screen } from "@testing-library/react-native"
import { router } from "expo-router"

import type { EffectiveSubject } from "@/features/subject-customization/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"

import { EventSubjectNoteSection } from "./event-subject-note-section"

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
  "EventSubjectNoteSection on %s",
  (platform) => {
    usePlatform(platform)

    it.each([undefined, "", "   "])(
      "renders nothing for the note %j",
      async (note) => {
        await render(
          <EventSubjectNoteSection
            subject={{ ...base, note, isCustomized: true }}
          />,
        )
        expect(screen.queryByTestId("event-subject-note-section")).toBeNull()
        expect(screen.queryByText("Subject note")).toBeNull()
      },
    )

    it("shows the note and opens the subject editor", async () => {
      await render(
        <EventSubjectNoteSection
          subject={{
            ...base,
            title: "Algorithmique",
            note: "  Bât. Nautibus, apporter PC\n",
            isCustomized: true,
          }}
        />,
      )
      expect(screen.getByText("Subject note")).toBeOnTheScreen()
      expect(screen.getByText("Bât. Nautibus, apporter PC")).toBeOnTheScreen()
      await fireEvent.press(screen.getByTestId("event-subject-note-row"))
      expect(router.push).toHaveBeenCalledWith({
        pathname: "/subject-editor",
        params: { key: "inf3042_gr2_td_s1" },
      })
    })
  },
)
