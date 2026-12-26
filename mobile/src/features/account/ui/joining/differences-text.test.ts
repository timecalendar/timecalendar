import type { FieldDifference } from "@timecalendar/client-core/sync"

import i18n from "@/i18n"

import { getDifferencesText, getNotKeptText } from "./differences-text"

const differs = (kind: string, record: string, field: string) =>
  ({
    kind,
    record,
    name: record,
    field,
    onDevice: "a",
    inAccount: "b",
  }) as FieldDifference

const maths = [
  differs("subject", "maths", "title"),
  differs("subject", "maths", "note"),
]
const physics = differs("subject", "physics", "color")
const event = differs("personalEvent", "maths", "location")

afterAll(() => i18n.changeLanguage("en"))

// The words of docs/projects/cloud-sync/screens.md.
it.each([
  [
    "a subject with another name and another note",
    maths,
    "1 matière a un nom, une couleur ou une note différents ici. Votre compte garde les siens.",
    "1 subject has a different name, colour or note here. Your account keeps its own.",
  ],
  [
    "two subjects",
    [...maths, physics],
    "2 matières ont un nom, une couleur ou une note différents ici. Votre compte garde les siens.",
    "2 subjects have a different name, colour or note here. Your account keeps its own.",
  ],
  [
    "an event",
    [event],
    "1 élément est différent ici. Votre compte garde ses valeurs.",
    "1 item is different here. Your account keeps its values.",
  ],
  [
    "a subject and an event with the same id",
    [...maths, event],
    "2 éléments sont différents ici. Votre compte garde ses valeurs.",
    "2 items are different here. Your account keeps its values.",
  ],
  [
    "a field that the sentence about subjects does not name",
    [differs("subject", "maths", "emoji")],
    "1 élément est différent ici. Votre compte garde ses valeurs.",
    "1 item is different here. Your account keeps its values.",
  ],
])("counts items, not fields: %s", async (_, notKept, fr, en) => {
  await i18n.changeLanguage("fr")
  expect(getNotKeptText(notKept, i18n.t)).toBe(fr)
  await i18n.changeLanguage("en")
  expect(getNotKeptText(notKept, i18n.t)).toBe(en)
})

it("counts the same after the joining", () => {
  expect(getDifferencesText(maths, i18n.t)).toMatch(/^1 subject had/)
  expect(getDifferencesText([...maths, event], i18n.t)).toMatch(/^2 items were/)
})
