import "fake-indexeddb/auto"
import { configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "sonner"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { storeContent } from "../../../sync/testing/seriesContent"
import {
  BASKETS,
  linesOf,
  named,
  THURSDAYS,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { field, fill, formIsClosed, pickRepeat } from "../../testing/repeatForm"
import {
  click,
  openDate,
  questionTakesAnswers,
} from "../../testing/seriesScreen"

// All the dates of a series go one week later. A question about the date that is now on
// 5 November is over the form when the student takes that move back: the date is on
// 29 October again, and 5 November is another date. The question never answers for that
// one. The one of the details: see `ownEdits.test.tsx`.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const HAS_CHANGED =
  "Ces événements ont changé entre-temps. Vérifiez votre choix."

const ALL = named(THURSDAYS)
const lines = () => linesOf(seriesContentOf(useWorkspaceStore.getState()))
const undoTheMove = async () => {
  const notice = (await screen.findByText("Événements modifiés")).closest("li")!
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}
const itAsksAbout = async (day: string) => {
  const answer = await screen.findByRole("radio", { name: "Cet événement" })
  await waitFor(() =>
    expect(answer.closest("label")).toHaveTextContent(`Jeu. ${day} 2026`),
  )
  await questionTakesAnswers()
}
const DELETES = "Supprimer les dates suivantes ?"
const itDeletesFrom = async (day: string) => {
  await screen.findByText(DELETES)
  expect(screen.getByRole("dialog")).toHaveTextContent(`Du ${day}`)
  await questionTakesAnswers()
}
const isBack = async () => {
  await waitFor(() => expect(lines()).toEqual(ALL))
  await questionTakesAnswers()
}
beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("a question, %s", (_name, open) => {
  let slowDown: Awaited<ReturnType<typeof openElsewhere>>["slowDown"]
  beforeEach(async () => {
    toast.dismiss()
    const page = await openElsewhere(open)
    slowDown = page.slowDown
    await page.elsewhere(() => page.write(storeContent(BASKETS)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await fill("Date de début", "2026-11-05")
    await click("Enregistrer")
    await userEvent.click(
      await screen.findByRole("radio", { name: "Tous les événements" }),
    )
    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveTextContent(
        "Jeudi 5 novembre 2026",
      ),
    )
  })

  it("about a new title is asked again about 29 October", async () => {
    await click("Modifier")
    await fill("Titre", "Match")
    await click("Enregistrer")
    await itAsksAbout("5 novembre")
    await undoTheMove()
    await isBack()
    await click("Enregistrer")
    await screen.findByText(HAS_CHANGED)
    await itAsksAbout("29 octobre")
    expect(lines()).toEqual(ALL)

    await click("Enregistrer")
    await formIsClosed()
    await waitFor(() =>
      expect(lines()).toEqual(
        ALL.map((line) => (line === "10-29 Basket" ? "10-29 Match" : line)),
      ),
    )
  })

  it("about “Jamais” is asked again about the dates after 29 October", async () => {
    await click("Modifier")
    await pickRepeat(/^Jamais/)
    await click("Enregistrer")
    await itDeletesFrom("12 nov.")
    await undoTheMove()
    await isBack()
    await click("Supprimer")
    await screen.findByText(HAS_CHANGED)
    await itDeletesFrom("5 nov.")
    expect(lines()).toEqual(ALL)

    await click("Supprimer")
    await formIsClosed()
    await waitFor(() => expect(lines()).toEqual(ALL.slice(0, 3)))
  })

  it("about a new interval is asked again, from 29 October", async () => {
    await click("Modifier")
    await pickRepeat(/^Toutes les 2 semaines/)
    await click("Enregistrer")
    await questionTakesAnswers()
    await undoTheMove()
    await isBack()
    await click("Enregistrer")
    await screen.findByText(HAS_CHANGED)
    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    await waitFor(() =>
      expect(lines()).toEqual(named(["10-15", "10-22", "10-29", "11-12"])),
    )
  })

  it("is asked again when its answer waits behind the undo", async () => {
    await click("Modifier")
    await fill("Titre", "Match")
    await click("Enregistrer")
    await itAsksAbout("5 novembre")
    const goOn = slowDown()
    await undoTheMove()
    await click("Enregistrer")
    await goOn()
    await screen.findByText(HAS_CHANGED)
    await itAsksAbout("29 octobre")
    expect(lines()).toEqual(ALL)
    expect(field("Titre")).toHaveValue("Match")
  })
})
