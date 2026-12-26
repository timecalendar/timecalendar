import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useId, useState } from "react"
import { expect, fn, userEvent, waitFor } from "storybook/test"
import { ChoiceRows, type ChoiceRowsProps } from "./ChoiceRows"

function Controlled({
  value: first,
  onChange,
  labelledBy: name,
  rootSize,
  ...props
}: ChoiceRowsProps<string> & { rootSize?: string }) {
  const [value, setValue] = useState(first)
  const labelId = useId()
  return (
    <Box sx={{ width: 342, maxWidth: "100%" }}>
      {rootSize && <style>{`html { font-size: ${rootSize} }`}</style>}
      <Typography id={labelId} variant="h3" component="p" sx={{ mb: 4 }}>
        {name}
      </Typography>
      <ChoiceRows
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
        labelledBy={labelId}
      />
    </Box>
  )
}

const meta = {
  title: "Components/ChoiceRows",
  component: ChoiceRows<string>,
  render: (args) => <Controlled {...args} />,
  args: {
    labelledBy: "Quel groupe garder ?",
    value: "td1",
    onChange: fn(),
    onEnter: fn(),
    choices: [
      { value: "td1", label: "Groupe TD 1", hint: "24 cours par mois" },
      {
        value: "td2",
        label: "Groupe TD 2",
        hint: [
          "Du 17 septembre au 17 décembre 2026",
          <>
            31 cours, <strong>dont 4 le samedi</strong>
          </>,
        ],
      },
    ],
  },
} satisfies Meta<typeof ChoiceRows<string>>

export default meta
type Story = StoryObj<typeof meta>

/** The second line is part of the target too. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByText("dont 4 le samedi"))
    await expect(args.onChange).toHaveBeenLastCalledWith("td2")
    await expect(
      canvas.getByRole("radio", { name: "Groupe TD 2" }),
    ).toBeChecked()
  },
}

/** The arrows pick an answer, and Enter confirms it. */
export const WithTheKeyboard: Story = {
  args: { autoFocus: true },
  play: async ({ args, canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("radio", { name: "Groupe TD 1" })).toHaveFocus(),
    )
    await userEvent.keyboard("{ArrowDown}")
    const second = canvas.getByRole("radio", { name: "Groupe TD 2" })
    await expect(second).toBeChecked()
    await expect(second).toHaveFocus()
    await expect(getComputedStyle(second.closest("label")!).outlineStyle).toBe(
      "solid",
    )
    await userEvent.keyboard("{Enter}")
    await expect(args.onEnter).toHaveBeenCalledOnce()
  },
}

export const InDark: Story = { globals: { scheme: "dark" } }

export const WithoutHints: Story = {
  args: {
    labelledBy: "Marquer comme examen",
    value: "occurrence",
    choices: [
      { value: "occurrence", label: "Cette séance" },
      { value: "subject", label: "Toutes les séances" },
    ],
  },
}

export const LargeText: Story = {
  render: (args) => <Controlled {...args} rootSize="200%" />,
}

export const WithoutHintsInDark: Story = {
  ...WithoutHints,
  globals: { scheme: "dark" },
}
