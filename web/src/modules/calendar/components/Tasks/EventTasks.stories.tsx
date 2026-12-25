import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor } from "storybook/test"
import { inEnglish, withToasts } from "../../testing/storyWorkspace"
import { STORY_NOW } from "../storyFixtures"
import { openStoryTasks } from "../../testing/storyTasks"
import { TasksStory } from "./TasksStory"

const TEXTS = [
  "Rendre le TP 3",
  "Lire le chapitre 4\nExercices 2 et 5",
  "Préparer une question sur l’accessibilité",
]

/** Opens the details of an event from the list. */
const openEvent = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name }))
  await screen.findByRole("dialog")
}
const openClass = () => openEvent("Développement web 16")
const texts = () =>
  screen
    .getAllByRole("button", { name: /^(Modifier|Edit)\s?: / })
    .map(({ textContent }) => textContent)

const meta = {
  title: "Calendar/Tasks/Details",
  component: TasksStory,
  args: { now: STORY_NOW },
  decorators: [withToasts],
  beforeEach: openStoryTasks,
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 720 } },
  },
  play: openClass,
} satisfies Meta<typeof TasksStory>

export default meta
type Story = StoryObj<typeof meta>

export const OnAClass: Story = {}

export const Dark: Story = { globals: { scheme: "dark" } }

export const English: Story = { decorators: [inEnglish] }

export const EnglishDark: Story = { ...English, globals: { scheme: "dark" } }

export const Phone: Story = {
  globals: { viewport: { value: "phone", isRotated: false } },
}

export const OnAPersonalEvent: Story = { play: () => openEvent("Dentiste 17") }

export const WithoutTasks: Story = {
  play: () => openEvent("Développement web 15"),
}

export const WithoutTasksInDark: Story = {
  ...WithoutTasks,
  globals: { scheme: "dark" },
}

/** The button opens the field, ready to type. */
export const FirstTask: Story = {
  play: async () => {
    await openEvent("Développement web 15")
    await userEvent.click(
      screen.getByRole("button", { name: "Ajouter une tâche" }),
    )
    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Nouvelle tâche" }),
      ).toHaveFocus(),
    )
  },
}

/** Quiet in each row, and red for the task that it would delete. */
export const RemoveFocused: Story = {
  play: async () => {
    await openClass()
    const [first, second] = screen.getAllByRole("button", {
      name: /^Supprimer : /,
    })
    // From the button before it, so the keyboard brings the focus.
    second!.focus()
    await userEvent.tab({ shift: true })
    await userEvent.tab()
    await expect(second).toHaveFocus()
    const red = getComputedStyle(document.documentElement).getPropertyValue(
      "--tc-palette-feedback-danger-fg",
    )
    await waitFor(() => expect(second).toHaveStyle({ color: red }))
    await expect(first).not.toHaveStyle({ color: red })
  },
}

export const RemoveFocusedDark: Story = {
  ...RemoveFocused,
  globals: { scheme: "dark" },
}

/** Moved to the end with the keyboard, where only one button is left. */
export const Moved: Story = {
  play: async () => {
    await openClass()
    await expect(texts()).toEqual(TEXTS)
    screen.getByRole("button", { name: "Descendre : Rendre le TP 3" }).focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(texts()[1]).toBe(TEXTS[0]))
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(texts()[2]).toBe(TEXTS[0]))
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Monter : Rendre le TP 3" }),
      ).toHaveFocus(),
    )
  },
}

const TOO_LONG = "Lire ".repeat(500)

/** A text that is too long is refused, never cut. */
export const TooLong: Story = {
  play: async () => {
    await openClass()
    await userEvent.click(
      screen.getByRole("button", { name: "Modifier : Rendre le TP 3" }),
    )
    const field = await screen.findByRole("textbox", { name: "Tâche" })
    await userEvent.clear(field)
    await userEvent.paste(TOO_LONG)
    await userEvent.keyboard("{Enter}")
    await screen.findByText(/caractères au maximum/)
    await expect(field).toHaveValue(TOO_LONG)
  },
}

export const Removed: Story = {
  play: async () => {
    await openClass()
    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer : Rendre le TP 3" }),
    )
    const undo = await screen.findByRole("button", { name: "Annuler" })
    await waitFor(() => expect(undo).toHaveFocus())
    await expect(texts()).toEqual(TEXTS.slice(1))
  },
}

export const RemovedEnglishDark: Story = {
  ...EnglishDark,
  play: async () => {
    await openClass()
    await userEvent.click(
      screen.getByRole("button", { name: "Delete: Rendre le TP 3" }),
    )
    const undo = await screen.findByRole("button", { name: "Undo" })
    await waitFor(() => expect(undo).toHaveFocus())
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(texts()).toEqual(TEXTS))
  },
}
