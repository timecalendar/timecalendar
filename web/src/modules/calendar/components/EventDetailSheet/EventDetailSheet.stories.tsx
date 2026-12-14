import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { EventDetailSheet } from "./EventDetailSheet"
import { richEvent, storyEvent } from "../storyFixtures"

const meta = {
  title: "Calendar/EventDetailSheet",
  component: EventDetailSheet,
  args: { event: richEvent, open: true, onClose: fn() },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 640 } },
  },
} satisfies Meta<typeof EventDetailSheet>

export default meta
type Story = StoryObj<typeof meta>

/** Room (copyable), teachers, tags and a linkified description. */
export const RichCourse: Story = {}

export const CanceledCourse: Story = {
  args: {
    event: storyEvent({
      title: "Développement web",
      type: "tp",
      color: "#F59E0B",
      canceled: true,
      location: "Salle C12",
    }),
  },
}

export const Exam: Story = {
  args: {
    event: storyEvent({
      title: "Examen final de mathématiques discrètes",
      type: "exam",
      color: "#8B5CF6",
      location: "Gymnase",
      teachers: [],
      description: "Calculatrice non autorisée.",
    }),
  },
}

export const AllDay: Story = {
  args: {
    event: storyEvent({
      title: "Semaine d’intégration",
      allDay: true,
      type: "class",
      color: "#E91E63",
      start: "2026-12-14T00:00:00.000Z",
      end: "2026-12-19T00:00:00.000Z",
      location: null,
      teachers: [],
    }),
  },
}

/** Workspace sheet: Customize subject lives in the options menu; a saved
 * subject note stays in the body and opens the subject editor. */
export const WithSubjectNote: Story = {
  args: {
    editable: true,
    onCustomizeSubject: fn(),
    event: {
      ...richEvent,
      isCustomized: true,
      subjectNote: "Code Moodle : BDD-L3\nPermanence mardi 14 h, bureau 204",
    },
  },
}

/** Phone: the same content as a bottom sheet. */
export const Phone: Story = {
  globals: { viewport: { value: "phone", isRotated: false } },
}
