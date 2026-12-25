import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn, userEvent } from "storybook/test"
import {
  SegmentedControl,
  type SegmentedControlProps,
} from "./SegmentedControl"

function Controlled({
  value: first,
  onChange,
  rootSize,
  ...props
}: SegmentedControlProps<string> & { rootSize?: string }) {
  const [value, setValue] = useState(first)
  return (
    <Box sx={{ width: 310, maxWidth: "100%" }}>
      {rootSize && <style>{`html { font-size: ${rootSize} }`}</style>}
      <SegmentedControl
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
  title: "Components/SegmentedControl",
  component: SegmentedControl<string>,
  render: (args) => <Controlled {...args} />,
  args: {
    label: "Vue",
    value: "week",
    onChange: fn(),
    options: [
      { value: "week", label: "Semaine", shortcut: "W" },
      { value: "day", label: "Jour", shortcut: "D" },
      { value: "agenda", label: "Agenda", shortcut: "A" },
    ],
  },
} satisfies Meta<typeof SegmentedControl<string>>

export default meta
type Story = StoryObj<typeof meta>

/** One is always picked: a second click on it changes nothing. */
export const Bar: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Semaine" }))
    await expect(args.onChange).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole("button", { name: "Agenda" }))
    await expect(args.onChange).toHaveBeenLastCalledWith("agenda")
    await expect(
      canvas.getByRole("button", { name: "Agenda" }),
    ).toHaveAttribute("aria-pressed", "true")
  },
}

export const BarInDark: Story = { globals: { scheme: "dark" } }

/** One stop for Tab. The arrows go from one to the next, and Space picks. */
export const WithTheKeyboard: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.tab()
    await expect(canvas.getByRole("button", { name: "Semaine" })).toHaveFocus()
    await userEvent.keyboard("{ArrowRight}")
    await expect(canvas.getByRole("button", { name: "Jour" })).toHaveFocus()
    await expect(args.onChange).not.toHaveBeenCalled()
    await userEvent.keyboard(" ")
    await expect(args.onChange).toHaveBeenLastCalledWith("day")
  },
}

const inAForm = {
  label: "Examens de la matière",
  value: "auto",
  variant: "field",
  options: [
    { value: "auto", label: "Automatique" },
    { value: "forced", label: "Toujours" },
    { value: "dismissed", label: "Jamais" },
  ],
} as const

export const Field: Story = { args: inAForm }

export const FieldInDark: Story = {
  args: inAForm,
  globals: { scheme: "dark" },
}

export const LargeText: Story = {
  args: inAForm,
  render: (args) => <Controlled {...args} rootSize="200%" />,
}
