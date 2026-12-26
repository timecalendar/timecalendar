import type { Meta, StoryObj } from "@storybook/react-vite"
import { RepeatRow } from "./RepeatRow"

const meta = {
  title: "Components/RepeatRow",
  component: RepeatRow,
  args: { text: "Tous les jeudis, jusqu’au 17 décembre 2026" },
} satisfies Meta<typeof RepeatRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const InDark: Story = { globals: { scheme: "dark" } }

/** The student changed this date alone. */
export const Changed: Story = { args: { note: "Modifié pour cette date" } }

export const ChangedInDark: Story = {
  ...Changed,
  globals: { scheme: "dark" },
}

/** No line of the text is left with one word. */
export const Long: Story = {
  args: {
    text: "Toutes les 2 semaines, le lundi, le mercredi et le jeudi, jusqu’au 17 déc. 2026",
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 300 }}>
        <Story />
      </div>
    ),
  ],
}

/** The rule comes from a newer version. */
export const Unknown: Story = {
  args: { text: "Répétition non prise en charge par cette version" },
}
