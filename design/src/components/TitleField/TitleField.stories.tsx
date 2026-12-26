import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn, userEvent, waitFor } from "storybook/test"
import { withLargeText } from "../../testing/largeText"
import { TitleField, type TitleFieldProps } from "./TitleField"

function Controlled({ value: first, onChange, ...props }: TitleFieldProps) {
  const [value, setValue] = useState(first)
  return (
    <Box sx={{ width: 342, maxWidth: "100%" }}>
      <TitleField
        {...props}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          onChange(event)
        }}
      />
    </Box>
  )
}

const meta = {
  title: "Components/TitleField",
  component: TitleField,
  render: (args) => <Controlled {...args} />,
  args: {
    label: "Titre",
    value: "",
    onChange: fn(),
    color: "#009688",
    required: true,
  },
} satisfies Meta<typeof TitleField>

export default meta
type Story = StoryObj<typeof meta>

const inDark = { globals: { scheme: "dark" } }

/** Its name shows in its place until something is typed. */
export const Empty: Story = {
  play: async ({ args, canvas }) => {
    const field = canvas.getByRole("textbox", { name: "Titre" })
    await userEvent.type(field, "Basket")
    await expect(field).toHaveValue("Basket")
    await expect(args.onChange).toHaveBeenCalledTimes(6)
    await userEvent.clear(field)
    await expect(field).toHaveAttribute("placeholder", "Titre")
  },
}

export const EmptyInDark: Story = { ...inDark }

export const Filled: Story = { args: { value: "Basket" } }

export const FilledInDark: Story = { ...Filled, ...inDark }

/** The line under it is in ink, and thicker. */
export const Focused: Story = {
  args: { value: "Basket" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Titre" }))
  },
}

export const FocusedInDark: Story = { ...Focused, ...inDark }

/** The end is cut until the student is in the field. */
export const LongTitle: Story = {
  args: { value: "Révisions du partiel de probabilités avec toute la promo" },
}

export const LongTitleOnPhone: Story = {
  ...LongTitle,
  globals: { viewport: { value: "phone" } },
}

export const WithError: Story = {
  args: { error: "Un titre est requis." },
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox", { name: "Titre" })
    await expect(field).toBeInvalid()
    await expect(field).toHaveAccessibleDescription("Un titre est requis.")
  },
}

export const WithErrorInDark: Story = { ...WithError, ...inDark }

/** The title grows with the text, and the line stays under it. */
export const LargeText: Story = {
  args: { value: "Basket" },
  beforeEach: withLargeText,
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox", { name: "Titre" })
    await waitFor(() => expect(getComputedStyle(field).fontSize).toBe("48px"))
    await expect(field.scrollHeight).toBeLessThanOrEqual(field.clientHeight + 1)
  },
}
