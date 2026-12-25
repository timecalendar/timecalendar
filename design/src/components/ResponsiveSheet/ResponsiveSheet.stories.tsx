import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { toast } from "sonner"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import { openPhoneKeyboard, withLargeText } from "../../testing/phoneKeyboard"
import { SheetAnswers } from "../SheetAnswers/SheetAnswers"
import { Toaster } from "../Toaster/Toaster"
import { ResponsiveSheet, type ResponsiveSheetProps } from "./ResponsiveSheet"

const Stateful = (args: ResponsiveSheetProps) => {
  const [open, setOpen] = useState(args.open)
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

/** A second page says what it is about. */
export const WithSubtitle: Story = {
  args: {
    ...WithActions.args,
    title: "Notifications",
    subtitle: "L3 Informatique, groupe TD 2",
  },
  play: async () => {
    await expect(
      await screen.findByRole("dialog", { name: /Notifications/ }),
    ).toHaveAccessibleDescription("L3 Informatique, groupe TD 2")
  },
}

export const WithSubtitleInDark: Story = {
  ...WithSubtitle,
  globals: { scheme: "dark" },
}

/** A form that starts with the name of its thing: the title only says what it is. */
export const QuietTitle: Story = {
  args: {
    ...WithActions.args,
    title: "Nouvelle matière",
    quietTitle: true,
    children: <TextField label="Nom" fullWidth size="small" sx={{ mt: 2 }} />,
  },
}

export const QuietTitleInDark: Story = {
  ...QuietTitle,
  globals: { scheme: "dark" },
}

const long = {
  ...WithActions.args,
  children: (
    <>
      {Array.from({ length: 30 }, (_, rank) => (
        <Typography key={rank} sx={{ mb: 2 }}>
          Cours {rank + 1}
        </Typography>
      ))}
      <TextField label="Note" fullWidth size="small" />
      <Box
        component="span"
        sx={{ position: "absolute", height: "1px", overflow: "hidden" }}
      >
        Tous les cours sont affichés
      </Box>
    </>
  ),
}

/** The body scrolls, the title and the answers stay in view. */
export const LongOnPhone: Story = {
  args: long,
  globals: { viewport: { value: "phone" } },
  play: async () => {
    const sheet = await screen.findByRole("dialog")
    const answer = screen.getByRole("button", { name: "Réessayer" })
    // Once it has slid in.
    await waitFor(() =>
      expect(sheet.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        window.innerHeight,
      ),
    )
    await expect(sheet.getBoundingClientRect().top).toBeGreaterThanOrEqual(47)
    // The text for screen readers alone gives it no second scroll bar.
    await expect(sheet.scrollHeight).toBe(sheet.clientHeight)
    await expect(answer.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    )
  },
}

/** The focus goes in, goes round, and comes back to what opened the sheet. */
export const WithTheKeyboard: Story = {
  args: { ...WithActions.args, open: false },
  play: async ({ args, canvas }) => {
    const opener = canvas.getByRole("button", { name: "Ouvrir" })
    await userEvent.click(opener)
    const sheet = await screen.findByRole("dialog")
    for (let press = 0; press < 5; press += 1) {
      await userEvent.tab()
      await expect(sheet.contains(document.activeElement)).toBe(true)
    }
    await userEvent.keyboard("{Escape}")
    await expect(args.onClose).toHaveBeenCalled()
    await waitFor(() => expect(opener).toHaveFocus())
  },
}

export const LongOnPhoneInDark: Story = {
  ...LongOnPhone,
  globals: { scheme: "dark", viewport: { value: "phone" } },
}

const boxOf = (element: Element) => element.getBoundingClientRect()

/** A keyboard leaves too little beside the title and the answers: all of it scrolls. */
export const SmallPhoneWithKeyboard: Story = {
  args: {
    title: "Personnaliser la matière",
    children: (
      <Stack spacing={4} sx={{ py: 2 }}>
        <TextField label="Nom" fullWidth size="small" />
        <TextField label="Lieu" fullWidth size="small" helperText="Une salle" />
      </Stack>
    ),
    actions: (
      <SheetAnswers cancel={<Button variant="text">Annuler</Button>}>
        <Button variant="contained">Enregistrer</Button>
      </SheetAnswers>
    ),
  },
  globals: { viewport: { value: "smallPhone" } },
  beforeEach: withLargeText,
  play: async () => {
    const sheet = await screen.findByRole("dialog")
    const field = screen.getByRole("textbox", { name: "Lieu" })
    const last = screen.getByRole("button", { name: "Annuler" })
    await userEvent.click(field)
    openPhoneKeyboard(260)
    const limit = window.innerHeight - 260
    await waitFor(async () => {
      await expect(Math.round(boxOf(sheet).bottom)).toBe(limit)
      await expect(boxOf(field).top).toBeGreaterThanOrEqual(boxOf(sheet).top)
      await expect(boxOf(field).bottom).toBeLessThanOrEqual(limit)
    })
    // One thing scrolls, and it goes to the last answer.
    const body = sheet.querySelector(".MuiDialogContent-root")!
    await expect(getComputedStyle(body).overflowY).toBe("visible")
    sheet.scrollTop = sheet.scrollHeight
    await waitFor(() => expect(boxOf(last).bottom).toBeLessThanOrEqual(limit))
    field.focus()
  },
}

export const SmallPhoneWithKeyboardInDark: Story = {
  ...SmallPhoneWithKeyboard,
  globals: { scheme: "dark", viewport: { value: "smallPhone" } },
}

/** A message on two lines comes over a high sheet, which leaves it the room. */
export const WithMessageOnPhone: Story = {
  ...LongOnPhone,
  render: (args) => (
    <>
      <Stateful {...args} />
      <Toaster />
    </>
  ),
  play: async ({ args }) => {
    await screen.findByRole("dialog")
    toast("Modification gardée jusqu’à la fermeture de la page.", {
      id: "over-a-sheet",
      duration: Infinity,
      action: { label: "Annuler", onClick: fn() },
    })
    const message = await screen.findByText(/^Modification gardée/)
    const close = screen.getByRole("button", { name: "Fermer" })
    await waitFor(async () => {
      const box = boxOf(message.closest("[data-sonner-toast]")!)
      await expect(Math.round(box.top)).toBe(16)
      await expect(boxOf(close).top).toBeGreaterThan(box.bottom)
    })
    await userEvent.click(close)
    await expect(args.onClose).toHaveBeenCalled()
    toast.dismiss("over-a-sheet")
  },
}
