import { changedClasses, SavedClass } from "./changed-classes"

const maths: SavedClass = {
  id: "1",
  title: "Maths",
  start: "2026-09-07T06:00:00.000Z",
  end: "2026-09-07T08:00:00.000Z",
  place: "Room 1",
}
const physics: SavedClass = { ...maths, id: "2", title: "Physics" }

describe("changedClasses", () => {
  it("says nothing when nothing changed", () => {
    expect(changedClasses([maths, physics], [physics, maths])).toEqual([])
  })

  it("lists each value of a class that changed", () => {
    expect(
      changedClasses(
        [maths, physics],
        [{ ...maths, title: "Algebra", place: "Room 2" }, physics],
      ),
    ).toEqual([
      '  - "Maths" of 2026-09-07T06:00:00.000Z\n' +
        '      title: "Maths" is now "Algebra"\n' +
        '      place: "Room 1" is now "Room 2"',
    ])
  })

  it("finds a class again when only its id changed", () => {
    expect(
      changedClasses([maths, physics], [physics, { ...maths, id: "9" }]),
    ).toEqual([
      '  - "Maths" of 2026-09-07T06:00:00.000Z\n      id: "1" is now "9"',
    ])
  })

  it("lists a class that is gone and a class that is new", () => {
    expect(changedClasses([maths], [])).toEqual([
      '  - "Maths" of 2026-09-07T06:00:00.000Z is gone',
    ])
    expect(changedClasses([], [physics])).toEqual([
      '  - "Physics" of 2026-09-07T06:00:00.000Z is new',
    ])
  })
})
