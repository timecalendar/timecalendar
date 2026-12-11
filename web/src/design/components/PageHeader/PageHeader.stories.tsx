import Button from "@mui/material/Button"
import Link from "@mui/material/Link"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { PageHeader } from "./PageHeader"

const meta = {
  title: "Components/PageHeader",
  component: PageHeader,
  parameters: { layout: "padded" },
  args: {
    title: "Aide et support",
    description:
      "Tout ce qu’il faut pour importer votre emploi du temps dans TimeCalendar, résoudre les problèmes les plus courants et nous contacter.",
  },
} satisfies Meta<typeof PageHeader>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithActions: Story = {
  args: {
    eyebrow: "Support",
    actions: <Link href="#en">Read in English</Link>,
  },
}

export const CenteredDisplay: Story = {
  args: {
    size: "display",
    align: "center",
    eyebrow: "Universités et écoles",
    title: "Choisissez votre établissement",
    description:
      "Sélectionnez votre université et accédez à votre emploi du temps personnalisé.",
    actions: <Button variant="contained">Rechercher</Button>,
  },
}

export const Section: Story = {
  args: { size: "h2", titleComponent: "h2", title: "Questions fréquentes" },
}
