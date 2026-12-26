import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn, userEvent } from "storybook/test"
import { withLargeText } from "../../testing/largeText"
import { WeekdayPicker, type WeekdayPickerProps } from "./WeekdayPicker"

function Controlled({
  value: first,
  onChange,
  width = 342,
  ...props
}: WeekdayPickerProps & { width?: number }) {
  const [value, setValue] = useState(first)
  return (
    <Box sx={{ width }}>
      <Typography id={props.labelledBy} variant="body2" sx={{ mb: 1.5 }}>
        Jours
      </Typography>
      <WeekdayPicker
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
      />
    </Box>
  )
}

const meta = {
  title: "Components/WeekdayPicker",
  component: WeekdayPicker,
  render: (args) => <Controlled {...args} />,
  args: { value: [1, 4], onChange: fn(), labelledBy: "days" },
  parameters: {
    a11y: {
      config: {
        // "Lun" is the start of "Lundi", and the rule wants a whole word.
        rules: [{ id: "label-content-name-mismatch", enabled: false }],
      },
    },
  },
} satisfies Meta<typeof WeekdayPicker>

export default meta
type Story = StoryObj<typeof meta>

const inDark = { globals: { scheme: "dark" } }

/** The days come in their order, whatever the order of the clicks. */
export const Several: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Mercredi" }))
    await expect(args.onChange).toHaveBeenLastCalledWith([1, 3, 4])
    await userEvent.click(canvas.getByRole("button", { name: "Mercredi" }))
    await expect(args.onChange).toHaveBeenLastCalledWith([1, 4])
  },
}

export const SeveralInDark: Story = { ...inDark }

/** One stop for Tab. The arrows move, and Space picks. */
export const WithTheKeyboard: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("group", { name: "Jours" })).toBeVisible()
    await userEvent.tab()
    await expect(canvas.getByRole("button", { name: "Lundi" })).toHaveFocus()
    await userEvent.keyboard("{ArrowRight}")
    const tuesday = canvas.getByRole("button", { name: "Mardi" })
    await expect(tuesday).toHaveFocus()
    await userEvent.keyboard(" ")
    await expect(tuesday).toHaveAttribute("aria-pressed", "true")
    await expect(args.onChange).toHaveBeenLastCalledWith([1, 2, 4])
    await userEvent.tab()
    await expect(document.body).toHaveFocus()
  },
}

export const WithTheKeyboardInDark: Story = { ...WithTheKeyboard, ...inDark }

/** The last day cannot be taken away. */
export const OnlyOne: Story = {
  args: { value: [4] },
  play: async ({ args, canvas }) => {
    const thursday = canvas.getByRole("button", { name: "Jeudi" })
    await userEvent.click(thursday)
    await expect(args.onChange).not.toHaveBeenCalled()
    await expect(thursday).toHaveAttribute("aria-pressed", "true")
  },
}

export const InEnglish: Story = {
  globals: { language: "en" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Thursday" })).toBeVisible()
  },
}

const lines = (canvas: { getAllByRole: (role: "button") => HTMLElement[] }) =>
  new Set(
    canvas.getAllByRole("button").map((day) => day.getBoundingClientRect().top),
  ).size

/** The seven days hold on one line of the smallest phone. */
export const OnSmallPhone: Story = {
  render: (args) => <Controlled {...args} width={272} />,
  globals: { viewport: { value: "phone" } },
  play: async ({ canvas }) => {
    await expect(lines(canvas)).toBe(1)
  },
}

/** On several lines, uncut. */
export const LargeText: Story = {
  beforeEach: withLargeText,
  play: async ({ canvas }) => {
    await expect(lines(canvas)).toBe(2)
    for (const day of canvas.getAllByRole("button"))
      await expect(day.scrollWidth).toBeLessThanOrEqual(day.offsetWidth)
  },
}
