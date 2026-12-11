import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { fn } from "storybook/test"
import { ResponsiveSheet, type ResponsiveSheetProps } from "./ResponsiveSheet"

const Stateful = (args: ResponsiveSheetProps) => {
  const [open, setOpen] = useState(true)
  const close = () => {
    setOpen(false)
    args.onClose()
  }
  return (
    <Stack sx={{ p: 6, alignItems: "flex-start" }}>
      <Button variant="contained" onClick={() => setOpen(true)}>
        Ouvrir
      </Button>
      <ResponsiveSheet {...args} open={open} onClose={close} />
    </Stack>
  )
}

const meta = {
  title: "Components/ResponsiveSheet",
  component: ResponsiveSheet,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onClose: fn(),
    title: "Erreur d’importation",
    children: (
      <Typography sx={{ color: "text.secondary" }}>
        Aïe, nous n’avons pas réussi à importer votre emploi du temps. Vérifiez
        vos groupes et réessayez.
      </Typography>
    ),
  },
  render: (args) => <Stateful {...args} />,
} satisfies Meta<typeof ResponsiveSheet>

export default meta
type Story = StoryObj<typeof meta>

export const Desktop: Story = {}

export const WithActions: Story = {
  args: {
    actions: (
      <>
        <Button variant="text">Annuler</Button>
        <Button variant="contained">Réessayer</Button>
      </>
    ),
  },
}

export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
}

export const Blocking: Story = {
  args: { dismissDisabled: true, title: "Importation en cours…" },
}
