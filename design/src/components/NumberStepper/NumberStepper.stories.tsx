import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn, userEvent } from "storybook/test"
import { withLargeText } from "../../testing/largeText"
import { NumberStepper, type NumberStepperProps } from "./NumberStepper"

function Controlled({ value: first, onChange, ...props }: NumberStepperProps) {
  const [value, setValue] = useState(first)
  return (
    <Box sx={{ width: "9.5rem", maxWidth: "100%" }}>
      <NumberStepper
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

const inFrench: NonNullable<NumberStepperProps["unit"]> = () => "fois"

const meta = {
  title: "Components/NumberStepper",
  component: NumberStepper,
  render: (args) => <Controlled {...args} />,
  args: {
    "aria-label": "Nombre de fois",
    value: 10,
    min: 1,
    max: 365,
    unit: inFrench,
    onChange: fn(),
  },
} satisfies Meta<typeof NumberStepper>

export default meta
type Story = StoryObj<typeof meta>

const inDark = { globals: { scheme: "dark" } }

/** The buttons go one by one, and never take the focus. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    const more = canvas.getByRole("button", { name: "Augmenter" })
    await userEvent.click(more)
    await userEvent.click(more)
    await expect(args.onChange).toHaveBeenLastCalledWith(12)
    await expect(canvas.getByRole("status")).toHaveTextContent("12 fois")
    await userEvent.click(canvas.getByRole("button", { name: "Diminuer" }))
    await expect(canvas.getByLabelText("Nombre de fois")).toHaveValue("11")
    await expect(document.body).toHaveFocus()
  },
}

export const DefaultInDark: Story = { ...inDark }

/** One stop for Tab. What is typed takes the place of the number. */
export const WithTheKeyboard: Story = {
  play: async ({ args, canvas }) => {
    const field = canvas.getByLabelText("Nombre de fois")
    await userEvent.tab()
    await expect(field).toHaveFocus()
    await userEvent.keyboard("24")
    await expect(args.onChange).toHaveBeenLastCalledWith(24)
    await userEvent.keyboard("{ArrowUp}")
    await expect(field).toHaveValue("25")
    await userEvent.keyboard("{ArrowDown}{ArrowDown}")
    await expect(field).toHaveValue("23")
    await userEvent.keyboard("{PageUp}")
    await expect(args.onChange).toHaveBeenLastCalledWith(33)
    await userEvent.tab()
    await expect(document.body).toHaveFocus()
  },
}

export const WithTheKeyboardInDark: Story = { ...WithTheKeyboard, ...inDark }

/** A number to replace is empty for a moment, and comes back if nothing is typed. */
export const BeingTyped: Story = {
  play: async ({ args, canvas }) => {
    const field = canvas.getByLabelText("Nombre de fois")
    await userEvent.click(field)
    await userEvent.keyboard("{Backspace}")
    await expect(field).toHaveValue("")
    await expect(args.onChange).not.toHaveBeenCalled()
    await userEvent.click(document.body)
    await expect(field).toHaveValue("10")
  },
}

export const Lowest: Story = {
  args: { value: 1 },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Diminuer" }),
    ).toBeDisabled()
  },
}

export const LowestInDark: Story = { ...Lowest, ...inDark }

/** A greater number stops at the last one. */
export const Highest: Story = {
  args: { value: 365 },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Augmenter" }),
    ).toBeDisabled()
    await userEvent.click(canvas.getByLabelText("Nombre de fois"))
    await userEvent.keyboard("999")
    await expect(canvas.getByLabelText("Nombre de fois")).toHaveValue("365")
    await expect(args.onChange).toHaveBeenCalledWith(9)
  },
}

export const WithoutUnit: Story = {
  args: {
    "aria-label": "Répéter toutes les",
    value: 2,
    max: 99,
    unit: undefined,
  },
}

export const InEnglish: Story = {
  args: {
    "aria-label": "Number of times",
    unit: (count) => (count === 1 ? "time" : "times"),
  },
  globals: { language: "en" },
}

export const LargeText: Story = {
  args: { value: 365 },
  beforeEach: withLargeText,
  play: async ({ canvas }) => {
    const field = canvas.getByLabelText<HTMLInputElement>("Nombre de fois")
    await expect(field.scrollWidth).toBeLessThanOrEqual(field.offsetWidth)
  },
}
