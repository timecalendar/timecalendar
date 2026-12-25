import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn, userEvent } from "storybook/test"
import { ColorSwatches, type ColorSwatchesProps } from "./ColorSwatches"

function Controlled({ value: first, onChange, ...props }: ColorSwatchesProps) {
  const [value, setValue] = useState(first)
  return (
    <Box sx={{ width: 342, maxWidth: "100%", p: 2 }}>
      <ColorSwatches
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
  title: "Components/ColorSwatches",
  component: ColorSwatches,
  render: (args) => <Controlled {...args} />,
  args: {
    label: "Couleur",
    title: "Couleur",
    value: "#283593",
    onChange: fn(),
    colors: [
      { value: "#C62828", label: "Rouge" },
      { value: "#283593", label: "Indigo" },
      { value: "#2E7D32", label: "Vert" },
      { value: "#FFEB3B", label: "Jaune" },
      { value: "#455A64", label: "Ardoise" },
    ],
  },
} satisfies Meta<typeof ColorSwatches>

export default meta
type Story = StoryObj<typeof meta>

/** The one that is picked has a ring and a check mark. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "Vert" }))
    await expect(args.onChange).toHaveBeenLastCalledWith("#2E7D32")
    await expect(canvas.getByRole("radio", { name: "Vert" })).toBeChecked()
    await expect(
      canvas.getByRole("radio", { name: "Indigo" }),
    ).not.toBeChecked()
  },
}

/** The ring is in ink: a dark colour would not show around itself. */
export const InDark: Story = { globals: { scheme: "dark" } }

/** Tab reaches the one that is picked, the arrows pick, from end to end. */
export const WithTheKeyboard: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.tab()
    await expect(canvas.getByRole("radio", { name: "Indigo" })).toHaveFocus()
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}")
    const last = canvas.getByRole("radio", { name: "Ardoise" })
    await expect(last).toHaveFocus()
    await expect(last).toBeChecked()
    await expect(args.onChange).toHaveBeenLastCalledWith("#455A64")
  },
}

/** The check mark is dark on a light colour. */
export const LightColor: Story = { args: { value: "#ffeb3b" } }

export const LightColorInDark: Story = {
  ...LightColor,
  globals: { scheme: "dark" },
}

export const Disabled: Story = { args: { disabled: true } }

export const DisabledInDark: Story = {
  ...Disabled,
  globals: { scheme: "dark" },
}

export const WithTheKeyboardInDark: Story = {
  ...WithTheKeyboard,
  globals: { scheme: "dark" },
}
