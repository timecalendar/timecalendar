import { findPickedClass } from "./picked-class"

const ALGEBRA = {
  uid: "C-1",
  title: "Algebra",
  start: "2026-10-27T09:00:00.000Z",
  location: "A1",
  calendarId: "cal-1",
  allDay: false,
}
const HISTORY = { ...ALGEBRA, uid: "C-2", title: "History", location: "B2" }
const TWIN = { ...ALGEBRA, uid: "C-3", location: "B2" }
const ELSEWHERE = { ...ALGEBRA, uid: "C-4", calendarId: "cal-2" }

type Row = Omit<typeof ALGEBRA, "location"> & { location: string | null }

it.each<[string, Row[], number]>([
  ["nothing changed", [HISTORY, ALGEBRA], 1],
  ["all the ids are new", [HISTORY, { ...ALGEBRA, uid: "N" }], 1],
  ["another class has its id", [{ ...HISTORY, uid: "C-1" }, TWIN], -1],
  ["only its room changed", [{ ...ALGEBRA, location: "Z9" }, TWIN], 0],
  ["it has no room any more", [{ ...ALGEBRA, location: null }], 0],
  [
    "two like it exchange their ids",
    [
      { ...TWIN, uid: "C-1" },
      { ...ALGEBRA, uid: "C-3" },
    ],
    1,
  ],
  ["its calendar shows it twice", [{ ...ALGEBRA, uid: "N" }, ALGEBRA], 1],
  [
    "its calendar shows it twice with new ids",
    [
      { ...ALGEBRA, uid: "N" },
      { ...ALGEBRA, uid: "M" },
    ],
    0,
  ],
  [
    "its id and its room are new",
    [{ ...ALGEBRA, uid: "N", location: "Z9" }],
    -1,
  ],
  [
    "its room changed, and another calendar has one like it",
    [ELSEWHERE, { ...ALGEBRA, location: "Z9" }],
    1,
  ],
  [
    "all the ids are new, in two calendars",
    [ELSEWHERE, { ...ALGEBRA, uid: "N" }],
    1,
  ],
  ["only another calendar has it", [ELSEWHERE], -1],
  ["another calendar has it with its id", [{ ...ELSEWHERE, uid: "C-1" }], -1],
  ["it is all day now", [{ ...ALGEBRA, allDay: true }], -1],
  ["it moved", [{ ...ALGEBRA, start: "2026-10-27T10:00:00.000Z" }], -1],
  ["it has another title", [{ ...ALGEBRA, title: "Algebra 2" }], -1],
  [
    "the school writes its texts with spaces, and its start in another way",
    [
      {
        ...ALGEBRA,
        uid: " C-1 ",
        title: " Algebra ",
        start: "2026-10-27T09:00:00Z",
        location: " A1 ",
      },
    ],
    0,
  ],
  ["there is no class", [], -1],
])("finds the class that was picked, or none: %s", (_, classes, at) => {
  expect(findPickedClass(ALGEBRA, classes)).toBe(classes[at])
})
