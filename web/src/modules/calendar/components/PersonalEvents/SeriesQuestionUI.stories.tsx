import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import {
  askToConfirm,
  askWhich,
  datesFrom,
} from "../../testing/seriesQuestions"
import { SeriesQuestionStory } from "../../testing/SeriesQuestionStory"

const END = "2026-12-17"
const WITH_TASKS = askWhich({
  this: { dates: 1, about: datesFrom("2026-10-29") },
  following: { dates: 7, about: datesFrom("2026-10-29", END) },
  all: { dates: 9, tasks: 2, about: datesFrom("2026-10-15", END, 1) },
})
const WITHOUT_END = askWhich({
  this: { dates: 1, about: datesFrom("2026-10-29") },
  following: { dates: null, about: datesFrom("2026-10-29", null) },
  all: { dates: null, tasks: 1, about: datesFrom("2026-10-15", null, 2) },
})

const meta = {
  title: "Calendar/PersonalEvents/Which dates",
  component: SeriesQuestionStory,
  args: {
    asked: WITH_TASKS,
    deed: "remove",
    onConfirm: fn(),
    onCancel: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 520 } },
  },
} satisfies Meta<typeof SeriesQuestionStory>

export default meta
type Story = StoryObj<typeof meta>

const PHONE = { viewport: { value: "phone", isRotated: false } }

/** With the keyboard: the arrows pick an answer, Enter confirms it. */
export const Delete: Story = {
  play: async ({ args }) => {
    const first = await screen.findByRole("radio", { name: "Cet événement" })
    await waitFor(() => expect(first).toHaveFocus())
    await expect(screen.getByRole("status")).toBeEmptyDOMElement()
    await userEvent.keyboard("{ArrowDown}{ArrowDown}")
    await expect(screen.getByRole("status")).toHaveTextContent(
      "2 tâches seront aussi supprimées.",
    )
    const confirm = screen.getByRole("button", {
      name: "Supprimer 9 événements",
    })
    // The sheet can still be on its way in.
    await waitFor(() => expect(confirm).toBeVisible())
    await userEvent.keyboard("{Enter}")
    await expect(args.onConfirm).toHaveBeenCalledWith("all")
  },
}

export const DeleteInDarkEnglishOnAPhone: Story = {
  globals: { scheme: "dark", language: "en", ...PHONE },
}

export const DeleteWithoutEnd: Story = { args: { asked: WITHOUT_END } }

export const Change: Story = { args: { deed: "change" } }

export const ChangeOnAPhone: Story = { ...Change, globals: PHONE }

/** Another device changed the dates: the numbers are not the ones of before. */
export const AskedAgain: Story = { args: { hasChanged: true } }

// One button: a new rule is never for one date only.

export const ChangeAll: Story = {
  args: { deed: "change", asked: askToConfirm("changeAll", true) },
  play: async () => {
    const button = await screen.findByRole("button", { name: "Modifier" })
    await waitFor(() => expect(button).toHaveFocus())
  },
}

export const ChangeFollowing: Story = {
  args: { deed: "change", asked: askToConfirm("changeFollowing", true) },
}

/** "Jamais" says the days that go, and how many events. */
export const DeleteFollowing: Story = {
  args: {
    deed: "change",
    asked: askToConfirm("deleteFollowing", true, {
      dates: 9,
      about: datesFrom("2026-10-22", END),
    }),
  },
}

export const DeleteFollowingInDarkEnglishOnAPhone: Story = {
  ...DeleteFollowing,
  globals: DeleteInDarkEnglishOnAPhone.globals,
}

/** Without an end, nobody can count them. */
export const DeleteFollowingWithoutEnd: Story = {
  args: {
    deed: "change",
    asked: askToConfirm("deleteFollowing", false, {
      dates: null,
      about: datesFrom("2026-10-22", null),
    }),
  },
}

/** The student changed every date that follows: none goes. */
export const DeleteFollowingWhenAllStay: Story = {
  args: { deed: "change", asked: askToConfirm("deleteFollowing", true) },
}
