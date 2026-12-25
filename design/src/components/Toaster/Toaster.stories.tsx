import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { toast } from "sonner"
import { expect, waitFor } from "storybook/test"
import { Toaster } from "./Toaster"

const ToastDemo = () => (
  <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
    <Button variant="outlined" onClick={() => toast("Lien copié")}>
      Default
    </Button>
    <Button
      variant="outlined"
      onClick={() => toast.success("Emploi du temps importé")}
    >
      Success
    </Button>
    <Button
      variant="outlined"
      onClick={() =>
        toast.error("Erreur d’importation", {
          description: "Vérifiez vos groupes et réessayez.",
        })
      }
    >
      Error
    </Button>
    <Button
      variant="outlined"
      onClick={() => toast.warning("Un cours a été déplacé")}
    >
      Warning
    </Button>
    <Button
      variant="outlined"
      onClick={() => toast.info("Actualisé il y a une minute")}
    >
      Info
    </Button>
    <Toaster position="bottom-right" expand />
  </Stack>
)

const meta = {
  title: "Components/Toaster",
  component: Toaster,
  render: () => <ToastDemo />,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Toaster>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Shown: Story = {
  play: async ({ canvas, userEvent }) => {
    for (const name of ["Default", "Success", "Error", "Warning", "Info"])
      await userEvent.click(canvas.getByRole("button", { name }))
    await waitFor(() =>
      expect(canvas.getByText("Actualisé il y a une minute")).toBeVisible(),
    )
  },
}

/** The button of a toast speaks in the typeface of the app. */
export const WithAction: Story = {
  render: () => (
    <Stack>
      <Button
        variant="outlined"
        onClick={() =>
          toast("Calendrier retiré", {
            // One message, even when the story before left its own.
            id: "removed",
            duration: Infinity,
            action: { label: "Annuler", onClick: () => {} },
          })
        }
      >
        Retirer
      </Button>
      <Toaster position="bottom-right" />
    </Stack>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Retirer" }))
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Annuler" })).toBeVisible(),
    )
  },
}

export const WithActionDark: Story = {
  ...WithAction,
  globals: { scheme: "dark" },
}
