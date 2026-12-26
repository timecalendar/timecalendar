import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor } from "storybook/test"
import {
  inEnglish,
  openStoryWorkspace,
  withToasts,
} from "../../testing/storyWorkspace"
import { HiddenClassesStory } from "./HiddenClassesStory"

const FRENCH = {
  options: "Options du cours",
  hide: "Masquer",
  all: "Toutes les séances",
  count: "Événements masqués (1)",
  none: "Événements masqués",
  undo: "Annuler",
}
const ENGLISH: typeof FRENCH = {
  options: "Class options",
  hide: "Hide",
  all: "All sessions",
  count: "Hidden events (1)",
  none: "Hidden events",
  undo: "Undo",
}

const web = () => screen.queryAllByRole("button", { name: /^Développement/ })

/** Opens the details of a class, then its menu, and chooses Hide. */
async function chooseHide(name: RegExp, texts: typeof FRENCH) {
  const [first] = await screen.findAllByRole("button", { name })
  await userEvent.click(first!)
  await userEvent.click(
    await screen.findByRole("button", { name: texts.options }),
  )
  await userEvent.click(
    await screen.findByRole("menuitem", { name: texts.hide }),
  )
}

const askWhich =
  (texts: typeof FRENCH): Story["play"] =>
  async () => {
    await chooseHide(/^Développement/, texts)
    const dialog = await screen.findByRole("dialog", { name: texts.hide })
    await waitFor(() => expect(dialog).toBeVisible())
    await expect(screen.getAllByRole("radio")[0]).toBeChecked()
  }

/** Hides every class with the name, then takes it back. */
const hideAll =
  (texts: typeof FRENCH): Story["play"] =>
  async (context) => {
    await askWhich(texts)!(context)
    await userEvent.click(screen.getByRole("radio", { name: texts.all }))
    await userEvent.click(screen.getByRole("button", { name: texts.hide }))
    await screen.findByRole("button", { name: texts.count })
    await expect(web()).toHaveLength(0)
    await userEvent.click(
      await screen.findByRole("button", { name: texts.undo }),
    )
    await screen.findByRole("button", { name: texts.none })
    await waitFor(() => expect(web()).toHaveLength(3))
  }

const meta = {
  title: "Calendar/HideClass",
  component: HiddenClassesStory,
  decorators: [withToasts],
  beforeEach: openStoryWorkspace,
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 640 } },
  },
} satisfies Meta<typeof HiddenClassesStory>

export default meta
type Story = StoryObj<typeof meta>

/** Several classes have this name: which ones? */
export const WhichOnes: Story = { play: askWhich(FRENCH) }

export const WhichOnesDark: Story = {
  ...WhichOnes,
  globals: { scheme: "dark" },
}

export const WhichOnesEnglish: Story = {
  decorators: [inEnglish],
  play: askWhich(ENGLISH),
}

export const WhichOnesEnglishDark: Story = {
  ...WhichOnesEnglish,
  globals: { scheme: "dark" },
}

export const WhichOnesOnAPhone: Story = {
  ...WhichOnes,
  globals: { viewport: { value: "phone", isRotated: false } },
}

export const HideAllThenUndo: Story = { play: hideAll(FRENCH) }

export const HideAllThenUndoEnglish: Story = {
  decorators: [inEnglish],
  play: hideAll(ENGLISH),
}

/** The only class with its name is hidden without a question. */
export const HideTheOnlyOne: Story = {
  play: async () => {
    await chooseHide(/^Bases de données/, FRENCH)
    await screen.findByRole("button", { name: FRENCH.count })
    const toast = await screen.findByText("Événement masqué")
    await waitFor(() => expect(toast).toBeVisible())
    await expect(web()).toHaveLength(3)
  },
}
