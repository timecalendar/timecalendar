import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useWorkspaceStore } from "../store/calendarStore"

// What a test does in the form of an event that repeats.

export const storedEvents = () => useWorkspaceStore.getState().personalEvents
export const field = (name: string) => screen.getByLabelText(name)
/** "Répéter", which comes a moment after the form. */
export const repeatLine = () =>
  screen.findByRole("combobox", { name: "Répéter" })
export const noRepeatLine = () =>
  screen.queryByRole("combobox", { name: "Répéter" })

/** Typed whole, as a browser gives a date or an hour. */
export const fill = async (name: string, value: string) => {
  const input = await screen.findByLabelText(name)
  await userEvent.clear(input)
  await userEvent.type(input, value)
  await userEvent.tab()
}
export const pickRepeat = async (name: RegExp) => {
  await userEvent.click(await repeatLine())
  await userEvent.click(await screen.findByRole("option", { name }))
}
export const formIsClosed = () =>
  waitFor(() => {
    if (screen.queryByLabelText("Titre")) throw new Error("The form is open")
  })
