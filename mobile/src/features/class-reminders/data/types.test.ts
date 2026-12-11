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
})
