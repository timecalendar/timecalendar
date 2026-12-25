import type { Meta, StoryObj } from "@storybook/react-vite"
import { AA_TEXT } from "@timecalendar/design/color"
import { paintedContrast } from "@timecalendar/design/testing"
import { expect } from "storybook/test"
import { BrandBand } from "@/components/ui/BrandBand"
import { TestimonialUI } from "./TestimonialUI"

const meta = {
  title: "School/Testimonial",
  component: TestimonialUI,
  args: {
    quote: "Je vois mes cours en un coup d’œil, même sans réseau.",
    author: "Camille, L2 Informatique",
  },
  decorators: [
    (Story) => (
      <BrandBand py={8}>
        <Story />
      </BrandBand>
    ),
  ],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TestimonialUI>

export default meta
type Story = StoryObj<typeof meta>

/** On the brand band and its translucent panel, the least contrast of the site. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    for (const text of [args.quote, args.author])
      await expect(
        paintedContrast(canvas.getByText(text, { exact: false })),
      ).toBeGreaterThanOrEqual(AA_TEXT)
  },
}
