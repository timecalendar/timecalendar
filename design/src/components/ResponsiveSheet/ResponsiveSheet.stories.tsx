import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { toast } from "sonner"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import { withLargeText } from "../../testing/largeText"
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

const boxOf = (element: Element) => element.getBoundingClientRect()

/** What scrolls in a sheet: the sheet, and nothing in it. */
const scrollersOf = (sheet: Element) =>
  [sheet, ...sheet.querySelectorAll("*")].filter(
    (element) =>
      element.scrollHeight > element.clientHeight + 1 &&
      /auto|scroll/.test(getComputedStyle(element).overflowY),
  )

/** The sheet scrolls, the title and the answers stay in view. */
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
    // 90 % of the screen, and half a pixel for the rounding.
    await expect(boxOf(sheet).height).toBeLessThanOrEqual(
      window.innerHeight * 0.9 + 0.5,
    )
    await expect(scrollersOf(sheet)).toEqual([sheet])
    const title = screen.getByRole("heading", { name: "Erreur d’importation" })
    const places = () =>
      [boxOf(title).top, boxOf(answer).bottom].map(Math.round)
    const atTheTop = places()
    await expect(atTheTop[1]).toBeLessThanOrEqual(window.innerHeight)
    sheet.scrollTop = sheet.scrollHeight
    await expect(sheet.scrollTop).toBeGreaterThan(0)
    await expect(places()).toEqual(atTheTop)
    // The end of the body is not left under the answers.
    await expect(
      boxOf(screen.getByRole("textbox", { name: "Note" })).bottom,
    ).toBeLessThanOrEqual(boxOf(answer).top)
    sheet.scrollTop = 0
  },
}

/** A step reached inside the sheet, with the way back. Lines show what is left. */
export const WithBack: Story = {
  args: { ...long, onBack: fn() },
  globals: { viewport: { value: "phone" } },
  play: async ({ args }) => {
    const sheet = await screen.findByRole("dialog")
    const lines = () =>
      [sheet.firstElementChild!, sheet.lastElementChild!].map(
        (part) => getComputedStyle(part).boxShadow !== "none",
      )
    await waitFor(() => expect(lines()).toEqual([false, true]))
    sheet.scrollTop = sheet.scrollHeight
    await waitFor(() => expect(lines()).toEqual([true, false]))
    await userEvent.click(screen.getByRole("button", { name: "Retour" }))
    await expect(args.onBack).toHaveBeenCalled()
    sheet.scrollTop = 0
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

/** The answers leave a field they cover to the keyboard, and nothing else moves. */
export const KeyboardOnPhone: Story = {
  args: long,
  globals: { viewport: { value: "phone" } },
  beforeEach: () => () => {
    Reflect.deleteProperty(window.visualViewport!, "height")
  },
  play: async () => {
    const sheet = await screen.findByRole("dialog")
    const note = screen.getByRole("textbox", { name: "Note" })
    const foot = sheet.lastElementChild!
    const position = () => getComputedStyle(foot).position
    await waitFor(() => expect(position()).toBe("sticky"))
    await waitFor(() =>
      expect(Math.round(boxOf(sheet).bottom)).toBe(window.innerHeight),
    )
    const covered = () => {
      const { left, top, width, height } = boxOf(note)
      const [x, y] = [left + width / 2, top + height / 2]
      return document.elementFromPoint(x, y) !== note
    }
    sheet.scrollTop += boxOf(note).top - boxOf(foot).top - 4
    note.focus({ preventScroll: true })
    await expect(covered()).toBe(true)
    const places = () => [
      sheet.scrollTop,
      sheet.scrollHeight,
      ...[sheet, sheet.firstElementChild!, note].flatMap((element) => [
        boxOf(element).top,
        boxOf(element).height,
      ]),
    ]
    const before = places()
    const setShownHeight = (height: number) => {
      Object.defineProperty(window.visualViewport!, "height", {
        configurable: true,
        value: height,
      })
      window.visualViewport!.dispatchEvent(new Event("resize"))
    }

    setShownHeight(window.innerHeight - 330)
    await waitFor(() => expect(position()).toBe("static"))
    await expect(covered()).toBe(false)
    await expect(places()).toEqual(before)

    setShownHeight(window.innerHeight)
    await waitFor(() => expect(position()).toBe("sticky"))
    await expect(places()).toEqual(before)
  },
}

/** Text at 200 % on a turned phone: the title and the answers scroll too. */
export const LargeTextOnTurnedPhone: Story = {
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
  globals: { viewport: { value: "smallPhone", isRotated: true } },
  beforeEach: withLargeText,
  play: async () => {
    const sheet = await screen.findByRole("dialog")
    const title = screen.getByRole("heading", { name: /^Personnaliser/ })
    await waitFor(() =>
      expect(getComputedStyle(title.parentElement!).position).toBe("static"),
    )
    for (const name of ["Nom", "Lieu"]) {
      const field = screen.getByRole("textbox", { name })
      await userEvent.click(field)
      field.scrollIntoView({ block: "nearest" })
      await expect(boxOf(field).top).toBeGreaterThanOrEqual(boxOf(sheet).top)
      await expect(boxOf(field).bottom).toBeLessThanOrEqual(boxOf(sheet).bottom)
    }
    // One thing scrolls, and it goes to the last answer.
    await expect(scrollersOf(sheet)).toEqual([sheet])
    sheet.scrollTop = sheet.scrollHeight
    await expect(
      boxOf(screen.getByRole("button", { name: "Enregistrer" })).bottom,
    ).toBeLessThanOrEqual(window.innerHeight)
  },
}

/** A message on two lines comes over a high sheet, which leaves it the room. */
export const WithMessageOnPhone: Story = {
  args: long,
  globals: { viewport: { value: "smallPhone" } },
  render: (args) => (
    <>
      <Stateful {...args} />
      <Toaster />
    </>
  ),
  play: async ({ args }) => {
    const sheet = await screen.findByRole("dialog")
    const { height } = boxOf(sheet)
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
    // The sheet takes the room back once the message is gone.
    await expect(boxOf(sheet).height).toBeLessThan(height)
    toast.dismiss("over-a-sheet")
    await waitFor(() => expect(boxOf(sheet).height).toBe(height))
    await userEvent.click(close)
    await expect(args.onClose).toHaveBeenCalled()
  },
}
