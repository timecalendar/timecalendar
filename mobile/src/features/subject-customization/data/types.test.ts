import {
  buildSubjectOverride,
  hasCustomization,
  normalizeHexColor,
  rowToSubjectOverride,
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
  type SubjectOverrideRow,
  subjectOverrideToRow,
} from "./types"

const NOW = new Date("2026-12-11T08:00:00.000Z")

function row(partial: Partial<SubjectOverrideRow> = {}): SubjectOverrideRow {
  return {
    normalizedKey: "inf3042",
    rawTitle: "INF3042",
    customTitle: "Algorithmique",
    customColor: "#1565c0",
    emoji: "💻",
    note: "Apporter PC",
    updatedAt: "2026-12-11T08:00:00.000Z",
    ...partial,
  }
}

describe("normalizeHexColor", () => {
  it("accepts six hex digits with or without #, upper-cased", () => {
    expect(normalizeHexColor("#1565c0")).toBe("#1565C0")
    expect(normalizeHexColor(" 1565C0 ")).toBe("#1565C0")
  })

  it("rejects anything else", () => {
    for (const value of ["", "#FFF", "#GGGGGG", "red", "#1565C0FF", null])
      expect(normalizeHexColor(value)).toBeUndefined()
    expect(normalizeHexColor(undefined)).toBeUndefined()
  })
})

describe("row mappers", () => {
  it("decodes a row and encodes it back", () => {
    const decoded = rowToSubjectOverride(row())
    expect(decoded).toEqual({
      normalizedKey: "inf3042",
      rawTitle: "INF3042",
      customTitle: "Algorithmique",
      customColor: "#1565C0",
      emoji: "💻",
      note: "Apporter PC",
      updatedAt: NOW,
    })
    expect(subjectOverrideToRow(decoded)).toEqual(
      row({ customColor: "#1565C0" }),
    )
  })

  it("decodes a lower-case stored color to the canonical spelling", () => {
    expect(
      rowToSubjectOverride(row({ customColor: "#2e7d32" })).customColor,
    ).toBe("#2E7D32")
  })

  it("drops a stored emoji outside the curated set", () => {
    expect(rowToSubjectOverride(row({ emoji: "🦄" })).emoji).toBeUndefined()
    expect(rowToSubjectOverride(row({ emoji: "\u2696" })).emoji).toBe("⚖️")
  })

  it("degrades blank, malformed and unparseable fields instead of throwing", () => {
    expect(
      rowToSubjectOverride(
        row({
          customTitle: "  ",
          customColor: "blue",
          emoji: null,
          note: "",
          updatedAt: "not a date",
        }),
      ),
    ).toMatchObject({
      customTitle: undefined,
      customColor: undefined,
      emoji: undefined,
      note: undefined,
      updatedAt: new Date(0),
    })
  })

  it("encodes undefined fields as NULL", () => {
    expect(
      subjectOverrideToRow({
        normalizedKey: "k",
        rawTitle: "K",
        customTitle: undefined,
        customColor: undefined,
        emoji: undefined,
        note: "n",
        updatedAt: NOW,
      }),
    ).toEqual({
      normalizedKey: "k",
      rawTitle: "K",
      customTitle: null,
      customColor: null,
      emoji: null,
      note: "n",
      updatedAt: "2026-12-11T08:00:00.000Z",
    })
  })
})

describe("buildSubjectOverride", () => {
  it("derives the key and trims every field", () => {
    expect(
      buildSubjectOverride(
        {
          rawTitle: "  INF3042_GR2  ",
          customTitle: "  Algo ",
          customColor: "#2e7d32",
          emoji: " 💻 ",
          note: " Salle 12 ",
        },
        NOW,
      ),
    ).toEqual({
      normalizedKey: "inf3042_gr2",
      rawTitle: "INF3042_GR2",
      customTitle: "Algo",
      customColor: "#2E7D32",
      emoji: "💻",
      note: "Salle 12",
      updatedAt: NOW,
    })
  })

  it("caps the custom title and the note", () => {
    const built = buildSubjectOverride(
      {
        rawTitle: "X",
        customTitle: "a".repeat(SUBJECT_TITLE_MAX_LENGTH + 10),
        note: "b".repeat(SUBJECT_NOTE_MAX_LENGTH + 10),
      },
      NOW,
    )
    expect(built?.customTitle).toHaveLength(SUBJECT_TITLE_MAX_LENGTH)
    expect(built?.note).toHaveLength(SUBJECT_NOTE_MAX_LENGTH)
  })

  it("never splits an emoji when capping (code-point boundary)", () => {
    const built = buildSubjectOverride(
      {
        rawTitle: "X",
        customTitle: `${"a".repeat(SUBJECT_TITLE_MAX_LENGTH - 1)}💻💻`,
      },
      NOW,
    )
    expect(built?.customTitle).toBe(
      `${"a".repeat(SUBJECT_TITLE_MAX_LENGTH - 1)}💻`,
    )
  })

  it("only keeps an emoji from the curated set", () => {
    expect(
      buildSubjectOverride({ rawTitle: "X", emoji: "📚", note: "n" }, NOW)
        ?.emoji,
    ).toBe("📚")
    expect(
      buildSubjectOverride({ rawTitle: "X", emoji: "📚📚", note: "n" }, NOW)
        ?.emoji,
    ).toBeUndefined()
    expect(
      buildSubjectOverride({ rawTitle: "X", emoji: "\uD83D" }, NOW),
    ).toBeNull()
  })

  it("does not count restating the feed title as a rename", () => {
    expect(
      buildSubjectOverride({ rawTitle: "MAT101", customTitle: "MAT101" }, NOW),
    ).toBeNull()
    expect(
      buildSubjectOverride({ rawTitle: "MAT101", customTitle: "Maths" }, NOW)
        ?.customTitle,
    ).toBe("Maths")
  })

  it("returns null when nothing is customized or the title is blank", () => {
    expect(
      buildSubjectOverride(
        { rawTitle: "MAT101", customTitle: " ", customColor: "nope" },
        NOW,
      ),
    ).toBeNull()
    expect(
      buildSubjectOverride({ rawTitle: "  ", emoji: "📚" }, NOW),
    ).toBeNull()
  })
})

describe("hasCustomization", () => {
  it("is true as soon as one field is set", () => {
    const empty = {
      customTitle: undefined,
      customColor: undefined,
      emoji: undefined,
      note: undefined,
    }
    expect(hasCustomization(empty)).toBe(false)
    expect(hasCustomization({ ...empty, note: "n" })).toBe(true)
    expect(hasCustomization({ ...empty, emoji: "📚" })).toBe(true)
    expect(hasCustomization({ ...empty, customColor: "#000000" })).toBe(true)
    expect(hasCustomization({ ...empty, customTitle: "t" })).toBe(true)
  })
})
