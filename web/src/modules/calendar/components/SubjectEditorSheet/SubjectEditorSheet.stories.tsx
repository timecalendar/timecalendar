import type { Meta, StoryObj } from "@storybook/react-vite"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import {
  closePhoneKeyboard,
  openPhoneKeyboard,
  withLargeText,
} from "@timecalendar/design/testing"
import { withToasts } from "../../testing/storyWorkspace"
import { SubjectEditorSheet } from "./SubjectEditorSheet"

const TITLE = "Bases de données"
const subject = {
  key: normalizeSubjectKey(TITLE),
  rawTitle: TITLE,
  displayTitle: TITLE,
  feedColor: "#10B981",
  effectiveColor: "#10B981",
  occurrences: 12,
  examRule: "auto",
  isCustomized: true,
} as const

const meta = {
  title: "Calendar/SubjectEditor",
  component: SubjectEditorSheet,
  args: { subject, open: true, onClose: fn() },
  decorators: [withToasts],
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 720 } },
  },
} satisfies Meta<typeof SubjectEditorSheet>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const InDark: Story = { globals: { scheme: "dark" } }

const phone = { viewport: { value: "phone", isRotated: false } }

export const Phone: Story = { globals: phone }

export const PhoneInDark: Story = { globals: { ...phone, scheme: "dark" } }

/** The form scrolls, and its answers stay in view. */
export const LargeText: Story = {
  globals: phone,
  beforeEach: withLargeText,
  play: async () => {
    const save = await screen.findByRole("button", { name: "Enregistrer" })
    await userEvent.click(await screen.findByRole("radio", { name: "Rouge" }))
    await waitFor(() => expect(save).toBeEnabled())
    for (const name of ["Réinitialiser", "Annuler", "Enregistrer"]) {
      const box = screen.getByRole("button", { name }).getBoundingClientRect()
      await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
      await expect(box.right).toBeLessThanOrEqual(window.innerWidth)
    }
  },
}

/** The last field is typed in, and the three answers are one scroll away. */
export const LargeTextWithKeyboard: Story = {
  globals: { viewport: { value: "smallPhone", isRotated: false } },
  beforeEach: withLargeText,
  play: async () => {
    const note = await screen.findByLabelText(/^Note de la/)
    await userEvent.click(note)
    openPhoneKeyboard(260)
    const limit = window.innerHeight - 260
    const sheet = screen.getByRole("dialog")
    await waitFor(async () => {
      const box = note.getBoundingClientRect()
      await expect(box.bottom).toBeLessThanOrEqual(limit)
      await expect(box.top).toBeGreaterThanOrEqual(
        sheet.getBoundingClientRect().top,
      )
    })
    sheet.scrollTop = sheet.scrollHeight
    for (const name of ["Réinitialiser", "Annuler", "Enregistrer"]) {
      const box = screen.getByRole("button", { name }).getBoundingClientRect()
      await expect(box.bottom).toBeLessThanOrEqual(limit)
    }
  },
}

/** What stays in view may still change after the size of the sheet. */
const frames = async () => {
  for (let frame = 0; frame < 5; frame += 1)
    await new Promise((resolve) => requestAnimationFrame(resolve))
}

/** A name is typed, then a choice further down is tapped: the keyboard goes. */
export const KeyboardThatCloses: Story = {
  globals: { viewport: { value: "smallPhone", isRotated: false } },
  beforeEach: () => closePhoneKeyboard,
  play: async () => {
    await userEvent.type(await screen.findByLabelText("Nom affiché"), "Bases")
    openPhoneKeyboard(260)
    const sheet = screen.getByRole("dialog")
    const bottom = () => Math.round(sheet.getBoundingClientRect().bottom)
    await waitFor(() => expect(bottom()).toBe(window.innerHeight - 260))
    await frames()
    const always = screen.getByRole("button", { name: "Toujours examen" })
    always.scrollIntoView({ block: "center" })
    await userEvent.click(always)
    closePhoneKeyboard()
    await waitFor(() => expect(bottom()).toBe(window.innerHeight))
    await frames()
    const box = always.getBoundingClientRect()
    const title = screen.getByRole("heading", { name: /^Personnaliser/ })
    const save = screen.getByRole("button", { name: "Enregistrer" })
    await expect(box.top).toBeGreaterThan(title.getBoundingClientRect().bottom)
    await expect(box.bottom).toBeLessThan(save.getBoundingClientRect().top)
  },
}

/** The title comes back over the colors as the keyboard goes: not over the picked one. */
export const ColorPickedAsKeyboardCloses: Story = {
  globals: KeyboardThatCloses.globals,
  beforeEach: () => closePhoneKeyboard,
  play: async () => {
    const name = await screen.findByLabelText("Nom affiché")
    await userEvent.type(name, "Bases")
    const sheet = screen.getByRole("dialog")
    const boxOf = (element: Element) => element.getBoundingClientRect()
    const setKeyboard = async (height: number) => {
      if (height) openPhoneKeyboard(height)
      else closePhoneKeyboard()
      await waitFor(() =>
        expect(Math.round(boxOf(sheet).bottom)).toBe(
          window.innerHeight - height,
        ),
      )
      await frames()
    }
    const title = screen.getByRole("heading", { name: /^Personnaliser/ })
    const red = screen.getByRole("radio", { name: "Rouge" })
    const save = screen.getByRole("button", { name: "Enregistrer" })

    // Too little room: the title is gone with the scroll.
    await setKeyboard(260)
    sheet.scrollTop += boxOf(red).top - boxOf(sheet).top - 16
    await expect(boxOf(title).bottom).toBeLessThan(boxOf(sheet).top)
    await userEvent.click(red)
    await setKeyboard(0)
    await expect(red).toBeChecked()
    // With its ring.
    await expect(boxOf(red).top - boxOf(title).bottom).toBeGreaterThan(4)
    await expect(boxOf(red).bottom).toBeLessThan(boxOf(save).top)

    // An answer is not in the form: its tap leaves the form where it is.
    await userEvent.click(name)
    await setKeyboard(200)
    sheet.scrollTop = 40
    // A tap gives the focus without a scroll, which the click of a test does not.
    save.focus({ preventScroll: true })
    await userEvent.click(save)
    await setKeyboard(0)
    await expect(sheet.scrollTop).toBe(40)
  },
}

/** At the answers, one more swipe moves the page behind: the form stays there. */
export const SwipePastTheEnd: Story = {
  globals: { viewport: { value: "phone", isRotated: false } },
  beforeEach: () => closePhoneKeyboard,
  play: async () => {
    await userEvent.type(await screen.findByLabelText("Nom affiché"), "Bases")
    const sheet = screen.getByRole("dialog")
    const bottom = () => Math.round(sheet.getBoundingClientRect().bottom)
    openPhoneKeyboard(360)
    await waitFor(() => expect(bottom()).toBe(window.innerHeight - 360))
    await frames()
    sheet.scrollTop = sheet.scrollHeight
    const { scrollTop } = sheet
    await expect(scrollTop).toBeGreaterThan(100)
    for (const movedBy of [3, 234, 269, 360]) {
      openPhoneKeyboard(360, movedBy)
      await frames()
      await expect(bottom()).toBe(window.innerHeight - 360 + movedBy)
      await expect(sheet.scrollTop).toBe(scrollTop)
    }
    // The line of suggestions goes: the name, scrolled away, does not come back.
    openPhoneKeyboard(312, 312)
    await frames()
    await expect(sheet.scrollTop).toBeGreaterThan(scrollTop - 60)
  },
}

/** A saved colour that is not one of the palette. */
export const ColorOutsideThePalette: Story = {
  args: { subject: { ...subject, effectiveColor: "#123456" } },
  play: async () => {
    const own = await screen.findByRole("radio", { name: "Couleur actuelle" })
    await expect(own).toBeChecked()
    await userEvent.click(screen.getByRole("radio", { name: "Rouge" }))
    await userEvent.click(own)
    await expect(own).toBeChecked()
  },
}
