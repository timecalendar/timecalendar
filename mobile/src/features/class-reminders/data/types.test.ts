import {
  CLASS_REMINDER_DEFAULTS,
  encodeClassReminderPrefs,
  parseClassReminderPrefs,
} from "./types"

describe("parseClassReminderPrefs", () => {
  it("defaults to OFF (opt-in only) with the documented trigger defaults", () => {
    expect(parseClassReminderPrefs(undefined)).toEqual({
      enabled: false,
      firstClassEnabled: true,
      firstClassLeadMinutes: 30,
      postGapEnabled: true,
      examsAndChecklistsEnabled: true,
      everyClassEnabled: false,
      eveningBriefingEnabled: true,
      eveningBriefingHour: 20,
      eveningBriefingMinute: 30,
      silentWhenNoClasses: true,
      onboardingPromptDismissed: false,
    })
  })

  it.each(["", "not json", "null", "[]", "42", '"text"'])(
    "falls back to the defaults for %j",
    (raw) => {
      expect(parseClassReminderPrefs(raw)).toEqual(CLASS_REMINDER_DEFAULTS)
    },
  )

  it("round-trips a valid record", () => {
    const prefs = {
      ...CLASS_REMINDER_DEFAULTS,
      enabled: true,
      firstClassLeadMinutes: 90 as const,
      eveningBriefingHour: 21,
      eveningBriefingMinute: 5,
    }
    expect(parseClassReminderPrefs(encodeClassReminderPrefs(prefs))).toEqual(
      prefs,
    )
  })

  it("repairs invalid fields one by one", () => {
    const parsed = parseClassReminderPrefs(
      JSON.stringify({
        enabled: "yes",
        postGapEnabled: false,
        firstClassLeadMinutes: 45,
        eveningBriefingHour: 24,
        eveningBriefingMinute: 7.5,
      }),
    )
    expect(parsed).toEqual({
      ...CLASS_REMINDER_DEFAULTS,
      postGapEnabled: false,
    })
  })

  // Opt-in is the one invariant a corrupt MMKV value must never break: no
  // shape of stored garbage may switch reminders on.
  it.each([
    ['{"enabled":1}', "a truthy number"],
    ['{"enabled":"true"}', "a string"],
    ['{"enabled":[true]}', "an array"],
    ['{"__proto__":{"enabled":true}}', "a prototype-polluting record"],
    ['{"enabled":null}', "null"],
    ['{"enabled":true', "truncated JSON"],
  ])("stays off for %s (%s)", (raw) => {
    expect(parseClassReminderPrefs(raw).enabled).toBe(false)
  })

  it("never yields an hour, minute or lead the planner cannot schedule", () => {
    const parsed = parseClassReminderPrefs(
      // 1e309 is Infinity once parsed; -1 is out of range; "90" is a string.
      '{"enabled":true,"eveningBriefingHour":1e309,"eveningBriefingMinute":-1,' +
        '"firstClassLeadMinutes":"90"}',
    )
    expect(parsed).toMatchObject({
      enabled: true,
      eveningBriefingHour: CLASS_REMINDER_DEFAULTS.eveningBriefingHour,
      eveningBriefingMinute: CLASS_REMINDER_DEFAULTS.eveningBriefingMinute,
      firstClassLeadMinutes: CLASS_REMINDER_DEFAULTS.firstClassLeadMinutes,
    })
    expect(
      parseClassReminderPrefs('{"eveningBriefingHour":"20"}')
        .eveningBriefingHour,
    ).toBe(CLASS_REMINDER_DEFAULTS.eveningBriefingHour)
    // The boundaries themselves are valid.
    expect(
      parseClassReminderPrefs(
        '{"eveningBriefingHour":0,"eveningBriefingMinute":59,"firstClassLeadMinutes":15}',
      ),
    ).toMatchObject({
      eveningBriefingHour: 0,
      eveningBriefingMinute: 59,
      firstClassLeadMinutes: 15,
    })
  })

  it("drops unknown and legacy keys instead of writing them back", () => {
    const parsed = parseClassReminderPrefs(
      '{"enabled":true,"legacyLeadMinutes":5,"debug":{"x":1}}',
    )
    expect(Object.keys(parsed).sort()).toEqual(
      Object.keys(CLASS_REMINDER_DEFAULTS).sort(),
    )
    expect(encodeClassReminderPrefs(parsed)).not.toContain("legacy")
  })
})
