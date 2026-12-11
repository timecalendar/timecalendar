import { describe, expect, it } from "vitest"
import { setEventExamStatus } from "./subjectReducers"
import { EMPTY_WORKSPACE } from "./workspaceReducers"
describe("setEventExamStatus", () => {
  const course = (autoDetected: boolean) => ({
    uid: "ev-1",
    title: "Réseaux",
    examResolution: { autoDetected },
  })

  it("marks or dismisses a single session with an occurrence override", () => {
    const marked = setEventExamStatus(
      EMPTY_WORKSPACE,
      course(false),
      true,
      "occurrence",
    )
    expect(marked.examOverrides.forcedUids).toEqual(["ev-1"])

    const dismissed = setEventExamStatus(
      EMPTY_WORKSPACE,
      course(true),
      false,
      "occurrence",
    )
    expect(dismissed.examOverrides.dismissedUids).toEqual(["ev-1"])
  })

  it("drops the override when detection already gives the wanted status", () => {
    const dismissed = setEventExamStatus(
      EMPTY_WORKSPACE,
      course(true),
      false,
      "occurrence",
    )
    const restored = setEventExamStatus(
      dismissed,
      course(true),
      true,
      "occurrence",
    )
    expect(restored.examOverrides.dismissedUids).toEqual([])
    expect(restored.examOverrides.forcedUids).toEqual([])
  })

  it("keeps a session override that goes against its subject rule", () => {
    const subject = setEventExamStatus(
      EMPTY_WORKSPACE,
      course(false),
      true,
      "subject",
    )
    const notThisOne = setEventExamStatus(
      subject,
      course(false),
      false,
      "occurrence",
    )
    expect(notThisOne.examOverrides.forcedSubjects).toEqual(["réseaux"])
    expect(notThisOne.examOverrides.dismissedUids).toEqual(["ev-1"])
  })

  it("sets an explicit subject rule for all sessions and clears the session override", () => {
    const marked = setEventExamStatus(
      EMPTY_WORKSPACE,
      course(false),
      true,
      "occurrence",
    )
    const all = setEventExamStatus(marked, course(false), true, "subject")
    expect(all.examOverrides.forcedUids).toEqual([])
    expect(all.examOverrides.forcedSubjects).toEqual(["réseaux"])

    const none = setEventExamStatus(all, course(false), false, "subject")
    expect(none.examOverrides.forcedSubjects).toEqual([])
    expect(none.examOverrides.dismissedSubjects).toEqual(["réseaux"])
  })
})
