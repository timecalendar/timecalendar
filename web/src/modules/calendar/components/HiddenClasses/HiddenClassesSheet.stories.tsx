import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor } from "storybook/test"
import { workspaceActions } from "../../store/calendarStore"
import {
  DATABASES,
  inEnglish,
  NETWORKS,
  openStoryWorkspace,
  refreshStory,
  WEB,
  withToasts,
} from "../../testing/storyWorkspace"
import { HiddenClassesStory } from "./HiddenClassesStory"

/** A name, a class, and one that the school removed since. */
async function hideSome() {
  await openStoryWorkspace()
  await workspaceActions.hideClass(WEB[0]!, "subject")
  await workspaceActions.hideClass(DATABASES, "occurrence")
  await workspaceActions.hideClass(NETWORKS, "occurrence")
  await refreshStory([...WEB, DATABASES], "2026-12-14T07:00:00.000Z")
}

/** Shows everything again, one row after the other. */
const showAll =
  (show: RegExp, empty: string): Story["play"] =>
  async () => {
    const buttons = () => screen.queryAllByRole("button", { name: show })
    await waitFor(() => expect(buttons()).toHaveLength(3))
    for (const left of [2, 1, 0]) {
      await userEvent.click(buttons()[0]!)
      await waitFor(() => expect(buttons()).toHaveLength(left))
      // The focus stays in the list although the button is gone.
      await expect(screen.getByRole("dialog")).toContainElement(
        document.activeElement as HTMLElement,
      )
    }
    await waitFor(() => expect(screen.getByText(empty)).toBeVisible())
  }

const meta = {
  title: "Calendar/HiddenClassesSheet",
  component: HiddenClassesStory,
  args: { listOpen: true },
  decorators: [withToasts],
  beforeEach: hideSome,
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 640 } },
  },
} satisfies Meta<typeof HiddenClassesStory>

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

export const EmptyEnglishDark: Story = {
  ...Empty,
  ...EnglishDark,
}

export const ShowAgain: Story = {
  play: showAll(/^(Afficher|Ne plus masquer) /, "Aucun événement masqué"),
}

export const ShowAgainEnglish: Story = {
  decorators: [inEnglish],
  play: showAll(/^(Show|Stop hiding) /, "No hidden events"),
}
