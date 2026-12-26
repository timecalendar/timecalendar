import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn, userEvent } from "storybook/test"
import { withLargeText } from "../../testing/largeText"
import { DateField, type DateFieldProps } from "./DateField"

function Controlled({
  value: first,
  onChange,
  width,
  ...props
}: DateFieldProps & { width?: number }) {
  const [value, setValue] = useState(first)
  return (
    <Box sx={{ width: width ?? 200, maxWidth: "100%" }}>
      <DateField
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
  title: "Components/DateField",
  component: DateField,
  render: (args) => <Controlled {...args} />,
  args: {
    label: "Date",
    value: "2026-10-15",
    onChange: fn(),
    required: true,
  },
} satisfies Meta<typeof DateField>

export default meta
type Story = StoryObj<typeof meta>

const inDark = { globals: { scheme: "dark" } }
const inWords = "jeu. 15 oct. 2026"

/** The day of the week is there until somebody types in the field. */
export const Filled: Story = {
  play: async ({ canvas }) => {
    const words = canvas.getByText(inWords)
    const field = canvas.getByLabelText("Date")
    await expect(words).toBeVisible()
    await expect(field).toHaveAccessibleDescription(inWords)
    await userEvent.click(field)
    await expect(words).not.toBeVisible()
    await userEvent.tab()
    await userEvent.click(document.body)
    await expect(words).toBeVisible()
  },
}

export const FilledInDark: Story = { ...inDark }

/** The digits of the browser, each part being typed. */
export const Focused: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByLabelText("Date"))
    await expect(canvas.getByText(inWords)).not.toBeVisible()
  },
}

export const FocusedInDark: Story = { ...Focused, ...inDark }

export const InEnglish: Story = {
  globals: { language: "en" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Thu, Oct 15, 2026")).toBeVisible()
  },
}

/** What the browser shows for a date to type. */
export const Empty: Story = { args: { value: "" } }

export const EmptyInDark: Story = { ...Empty, ...inDark }

export const WithError: Story = { args: { error: true } }

export const WithErrorInDark: Story = { ...WithError, ...inDark }

export const EmptyWithError: Story = { args: { value: "", error: true } }

const isWhole = (words: HTMLElement) =>
  words.getBoundingClientRect().right <=
  words.parentElement!.getBoundingClientRect().right - 36

/** The longest dates end before the icon, in the narrowest field that has them. */
export const LongestDate: Story = {
  args: { value: "2028-09-30" },
  play: async ({ canvas }) => {
    const words = canvas.getByText("sam. 30 sept. 2028")
    await expect(words).toBeVisible()
    await expect(isWhole(words)).toBe(true)
  },
}

export const OnPhone: Story = {
  render: (args) => <Controlled {...args} width={310} />,
  globals: { viewport: { value: "phone" } },
}

/** Without room for the words, the digits stay. */
export const LargeText: Story = {
  beforeEach: withLargeText,
  play: async ({ canvas }) => {
    await expect(canvas.getByText(inWords)).not.toBeVisible()
  },
}

/** The digits and the icon are whole on the smallest phone, in a `DetailRow`. */
export const LargeTextOnSmallPhone: Story = {
  render: (args) => <Controlled {...args} width={272} />,
  beforeEach: withLargeText,
  play: async ({ canvas }) => {
    const field = canvas.getByLabelText<HTMLInputElement>("Date")
    const copy = field.cloneNode() as HTMLInputElement
    copy.style.cssText = "position: absolute; width: auto"
    field.parentElement!.append(copy)
    const needed = copy.offsetWidth
    copy.remove()
    // The browser counts some room after the year too, which can go in the padding.
    await expect(needed).toBeLessThanOrEqual(field.offsetWidth + 14)
  },
}

export const LargeTextWithRoom: Story = {
  render: (args) => <Controlled {...args} width={420} />,
  beforeEach: withLargeText,
  play: async ({ canvas }) => {
    await expect(canvas.getByText(inWords)).toBeVisible()
    await expect(isWhole(canvas.getByText(inWords))).toBe(true)
  },
}
