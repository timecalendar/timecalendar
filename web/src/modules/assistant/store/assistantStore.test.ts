import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ASSISTANT_STORAGE_KEY, useAssistantStore } from "./assistantStore"

const school = {
  id: "school-1",
  name: "INSA Lyon",
  assistantSlug: "ade",
  fallbackAssistantSlug: undefined,
}

const stored = () =>
  JSON.parse(localStorage.getItem(ASSISTANT_STORAGE_KEY) ?? "null") as unknown

const rehydrate = () => useAssistantStore.persist.rehydrate()

describe("assistantStore", () => {
  beforeEach(async () => {
    useAssistantStore.setState({
      school: undefined,
      schoolName: undefined,
      gradeName: undefined,
    })
    localStorage.clear()
    await rehydrate()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("starts a session for a known school and forgets the typed details", () => {
    useAssistantStore
      .getState()
      .startWithoutSchool({ schoolName: "Mon école", gradeName: "L3" })
    useAssistantStore.getState().startWithSchool(school)

    const {
      school: current,
      schoolName,
      gradeName,
    } = useAssistantStore.getState()
    expect(current).toEqual({ id: "school-1", name: "INSA Lyon" })
    expect(schoolName).toBeUndefined()
    expect(gradeName).toBeUndefined()
  })

  it("persists the session as plain JSON under the historical key", () => {
    useAssistantStore
      .getState()
      .startWithoutSchool({ schoolName: "Mon école", gradeName: "L3" })

    expect(stored()).toEqual({ schoolName: "Mon école", gradeName: "L3" })
  })

  it("restores a session saved by a previous page view", async () => {
    localStorage.setItem(
      ASSISTANT_STORAGE_KEY,
      JSON.stringify({ school: { id: "school-2", name: "Lyon 1" } }),
    )

    await rehydrate()

    expect(useAssistantStore.getState().school).toEqual({
      id: "school-2",
      name: "Lyon 1",
    })
  })

  it("restores a legacy session that stored the whole school", async () => {
    localStorage.setItem(
      ASSISTANT_STORAGE_KEY,
      JSON.stringify({
        school: {
          id: "school-3",
          name: "Université de Lille",
          code: "lille",
          assistant: { slug: "celcat" },
        },
      }),
    )

    await rehydrate()

    expect(useAssistantStore.getState().school).toEqual({
      id: "school-3",
      name: "Université de Lille",
    })
  })

  it.each([
    ["invalid JSON", "{not json"],
    ["an unexpected shape", JSON.stringify({ school: "INSA" })],
  ])("starts empty when the stored session is %s", async (_, value) => {
    localStorage.setItem(ASSISTANT_STORAGE_KEY, value)

    await rehydrate()

    const {
      school: current,
      schoolName,
      gradeName,
    } = useAssistantStore.getState()
    expect({ current, schoolName, gradeName }).toEqual({
      current: undefined,
      schoolName: undefined,
      gradeName: undefined,
    })
  })

  it("keeps working when storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError")
    })

    await rehydrate()
    useAssistantStore.getState().startWithSchool(school)

    expect(useAssistantStore.getState().school?.id).toBe("school-1")
  })
})
