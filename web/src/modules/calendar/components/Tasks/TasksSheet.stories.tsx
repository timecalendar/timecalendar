import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor, within } from "storybook/test"
import {
  inEnglish,
  openStoryWorkspace,
  withToasts,
} from "../../testing/storyWorkspace"
import { STORY_NOW } from "../storyFixtures"
import { openStoryTasks } from "../../testing/storyTasks"
import { TasksStory } from "./TasksStory"

const meta = {
  title: "Calendar/Tasks/Page",
  component: TasksStory,
  args: { now: STORY_NOW, pageOpen: true },
  decorators: [withToasts],
  beforeEach: openStoryTasks,
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 900 } },
  },
} satisfies Meta<typeof TasksStory>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Dark: Story = { globals: { scheme: "dark" } }

export const English: Story = { decorators: [inEnglish] }

export const EnglishDark: Story = { ...English, globals: { scheme: "dark" } }

export const Phone: Story = {
  globals: { viewport: { value: "phone", isRotated: false } },
}

export const Empty: Story = { beforeEach: openStoryWorkspace }

export const EmptyEnglishDark: Story = { ...Empty, ...EnglishDark }

/** Gives a task without a class to one of the timetable, with the keyboard. */
const attach =
  (texts: { attach: string; undo: string; lost: string }): Story["play"] =>
  async () => {
    const lost = () => screen.getByRole("region", { name: texts.lost })
    const opener = await screen.findByRole("button", {
      name: `${texts.attach}Imprimer le polycopié`,
    })
    opener.focus()
    await userEvent.keyboard("{Enter}")
    await userEvent.type(await screen.findByRole("combobox"), "web{Enter}")
    const undo = await screen.findByRole("button", { name: texts.undo })
    await waitFor(() => expect(undo).toHaveFocus())
    await expect(
      within(lost()).queryByText("Imprimer le polycopié"),
    ).not.toBeInTheDocument()
  }

export const Attached: Story = {
  play: attach({
    attach: "Rattacher à un cours : ",
    undo: "Annuler",
    lost: "Tâches sans cours",
  }),
}

export const AttachedEnglishDark: Story = {
  ...EnglishDark,
  play: attach({
    attach: "Attach to a class: ",
    undo: "Undo",
    lost: "Tasks without a class",
  }),
}
