import { describe, expect, it } from "vitest"
import { Violation } from "./judge"
import { findKnown, KNOWN_ALARMS } from "./knownAlarms"
import type { Script } from "./script"
import { runScript } from "./world"

const byHand = KNOWN_ALARMS.at(-1)

describe("the known alarms", () => {
  it.each(KNOWN_ALARMS)("$seed: $rule", async ({ rule, script }) => {
    const { failure } = await runScript(script)
    const found = failure instanceof Violation ? failure.rule : failure
    // Gone, or another one: take it out of the list, or sort it again.
    expect(found).toBe(rule)
  })

  it("knows an alarm by its script", () => {
    const [first] = KNOWN_ALARMS
    if (!first) throw new Error("The list is empty")
    expect(findKnown(structuredClone(first.script))).toBe(first)
    expect(findKnown({ ...first.script, devices: 9 })).toBeNull()
  })

  it("a colour and an exam mark go back at a plain sync, and the title stays", async () => {
    if (!byHand) throw new Error("The list is empty")
    const readLine = async (script: Script) => {
      const { end } = await runScript(script)
      const line = end?.devices[0]?.offers[0]
      const { title, color, exam } = line?.fields ?? {}
      return { title, color, exam, closed: line?.closed }
    }
    const { script } = byHand
    const actions = script.actions.filter(({ a }) => a !== "restoreServer")
    const last = {
      title: "Title",
      color: "#00aa00",
      exam: "yes",
      closed: false,
    }
    expect(await readLine({ ...script, actions })).toEqual(last)
    const { color, exam, ...stays } = await readLine(script)
    expect(stays).toEqual({ title: "Title", closed: false })
    expect(color).not.toBe(last.color)
    expect(exam).not.toBe(last.exam)
  })
})
