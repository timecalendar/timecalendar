import {
  clearTimezoneRuntimeSupportCache,
  formatTimezoneOffset,
  getTimezoneCityLabel,
  getTimezoneRecord,
  getTimezoneTerritoryLabel,
  hasTimezoneRecord,
  isTimezoneRuntimeSupported,
  normalizeTimezoneSearch,
  searchTimezones,
  TIMEZONE_CATALOG,
} from "./timezone-catalog"
import { TIMEZONE_CATALOG_PROVENANCE } from "./timezone-catalog.generated"

const formerCurated = [
  "Europe/Paris",
  "America/Guadeloupe",
  "America/Martinique",
  "America/Cayenne",
  "America/Miquelon",
  "Indian/Reunion",
  "Indian/Mayotte",
  "Pacific/Noumea",
  "Pacific/Wallis",
  "Pacific/Tahiti",
]

describe("generated timezone catalog", () => {
  afterEach(clearTimezoneRuntimeSupportCache)

  it("records exact inputs and preserves curated values, aliases, and UTC", () => {
    expect(TIMEZONE_CATALOG_PROVENANCE).toEqual({
      "@vvo/tzdb": "6.198.0",
      "cldr-dates-full": "48.2.0",
      "cldr-localenames-full": "48.2.0",
      "tzdata zone.tab": "2026f",
    })
    expect(formerCurated.every((id) => getTimezoneRecord(id)?.id === id)).toBe(
      true,
    )
    expect(getTimezoneRecord("US/Eastern")?.id).toBe("US/Eastern")
    expect(getTimezoneRecord("UTC")?.id).toBe("UTC")
    expect(new Set(TIMEZONE_CATALOG.map(({ id }) => id)).size).toBe(
      TIMEZONE_CATALOG.length,
    )
  })

  // Regression (G3-M1): @vvo/tzdb groups zones by offset across countries, and
  // the generator used to copy the group leader's country and cities onto
  // every member (Indian/Reunion showed as "La Réunion · Émirats arabes unis").
  it.each([
    ["Indian/Reunion", "RE", "La Réunion", "La Réunion", "Réunion", "Réunion"],
    [
      "Pacific/Wallis",
      "WF",
      "Wallis & Futuna",
      "Wallis-et-Futuna",
      "Wallis & Futuna",
      "Wallis & Futuna",
    ],
    [
      "Europe/Amsterdam",
      "NL",
      "Amsterdam",
      "Pays-Bas",
      "Amsterdam",
      "Netherlands",
    ],
    [
      "Europe/Luxembourg",
      "LU",
      "Luxembourg",
      "Luxembourg",
      "Luxembourg",
      "Luxembourg",
    ],
    ["Europe/Stockholm", "SE", "Stockholm", "Suède", "Stockholm", "Sweden"],
    ["Europe/Oslo", "NO", "Oslo", "Norvège", "Oslo", "Norway"],
    [
      "Europe/Copenhagen",
      "DK",
      "Copenhague",
      "Danemark",
      "Copenhagen",
      "Denmark",
    ],
    ["Africa/Dakar", "SN", "Dakar", "Sénégal", "Dakar", "Senegal"],
    ["Africa/Accra", "GH", "Accra", "Ghana", "Accra", "Ghana"],
    [
      "Atlantic/Reykjavik",
      "IS",
      "Reykjavik",
      "Islande",
      "Reykjavik",
      "Iceland",
    ],
    ["America/Creston", "CA", "Creston", "Canada", "Creston", "Canada"],
  ])(
    "labels %s with its own country and city",
    (id, countryCode, frCity, frTerritory, enCity, enTerritory) => {
      const record = getTimezoneRecord(id)!
      expect(record.countryCode).toBe(countryCode)
      expect(getTimezoneCityLabel(record, "fr")).toBe(frCity)
      expect(getTimezoneTerritoryLabel(record, "fr")).toBe(frTerritory)
      expect(getTimezoneCityLabel(record, "en")).toBe(enCity)
      expect(getTimezoneTerritoryLabel(record, "en")).toBe(enTerritory)
    },
  )

  it.each([
    ["Pays-Bas", "Europe/Amsterdam"],
    ["Suède", "Europe/Stockholm"],
    ["Norvège", "Europe/Oslo"],
    ["Danemark", "Europe/Copenhagen"],
    ["Sénégal", "Africa/Dakar"],
    ["Islande", "Atlantic/Reykjavik"],
    ["Réunion", "Indian/Reunion"],
  ])("finds the French country name %s as %s", (query, expected) => {
    expect(searchTimezones(query, "fr").map(({ id }) => id)).toContain(expected)
  })

  it("never attaches another zone's country to a group member", () => {
    expect(
      searchTimezones("Émirats arabes unis", "fr").map(({ id }) => id),
    ).not.toContain("Indian/Reunion")
    expect(searchTimezones("Belgique", "fr").map(({ id }) => id)).toEqual([
      "Europe/Brussels",
    ])
    // Deprecated aliases with no zone.tab row carry no borrowed country.
    expect(getTimezoneRecord("Iceland")?.countryCode).toBeUndefined()
  })

  it("falls back from missing CLDR exemplars to the identifier", () => {
    expect(getTimezoneCityLabel(getTimezoneRecord("Europe/Paris")!, "fr")).toBe(
      "Paris",
    )
    expect(
      getTimezoneCityLabel(
        {
          id: "Test/Readable_Name",
          mainCities: [],
          labels: { en: {}, fr: {} },
        },
        "en",
      ),
    ).toBe("Readable Name")
    expect(
      getTimezoneTerritoryLabel(
        {
          id: "Test/City",
          countryName: "Fallback country",
          mainCities: [],
          labels: { en: {}, fr: {} },
        },
        "en",
      ),
    ).toBe("Fallback country")
    expect(hasTimezoneRecord("Not/A_Zone")).toBe(false)
  })

  it.each([
    ["Lyon", "Europe/Paris"],
    ["London", "Europe/London"],
    ["Londres", "Europe/London"],
    ["France", "Europe/Paris"],
    ["europe paris", "Europe/Paris"],
  ])("finds %s as %s", (query, expected) => {
    expect(searchTimezones(query, "en").map(({ id }) => id)).toContain(expected)
  })

  it("normalizes accents and requires every token", () => {
    expect(normalizeTimezoneSearch("  Montréal/Québec  ")).toBe(
      "montreal quebec",
    )
    expect(searchTimezones("Montreal", "fr").map(({ id }) => id)).toEqual(
      searchTimezones("Montréal", "fr").map(({ id }) => id),
    )
    expect(searchTimezones("Paris impossible", "en")).toEqual([])
  })

  // The settings store loads this module at every start of the app.
  it("prepares the search data once, at the first search", () => {
    const normalize = jest.spyOn(String.prototype, "normalize")
    try {
      jest.isolateModules(() => {
        const catalog =
          jest.requireActual<typeof import("./timezone-catalog")>(
            "./timezone-catalog",
          )
        expect(catalog.hasTimezoneRecord("Europe/Paris")).toBe(true)
        expect(normalize).not.toHaveBeenCalled()

        expect(catalog.searchTimezones("Lyon", "fr")[0]?.id).toBe(
          "Europe/Paris",
        )
        expect(normalize.mock.calls.length).toBeGreaterThan(
          TIMEZONE_CATALOG.length,
        )

        // From here on, only the query itself is normalized.
        normalize.mockClear()
        expect(catalog.searchTimezones("Londres", "en")[0]?.id).toBe(
          "Europe/London",
        )
        expect(normalize).toHaveBeenCalledTimes(1)
      })
    } finally {
      normalize.mockRestore()
    }
  })

  it("pins the exact current value for empty queries", () => {
    expect(searchTimezones("   ", "fr", "Asia/Kathmandu")[0]?.id).toBe(
      "Asia/Kathmandu",
    )
    const firstIdentifier = searchTimezones("", "en")[0]!.id
    expect(searchTimezones("", "en", firstIdentifier)[0]?.id).toBe(
      firstIdentifier,
    )
    expect(searchTimezones("france paris", "en")[0]?.id).toBe("Europe/Paris")
  })

  it("classifies runtime support totally", () => {
    expect(isTimezoneRuntimeSupported("UTC")).toBe(true)
    expect(isTimezoneRuntimeSupported("Not/A_Zone")).toBe(false)
  })

  it("keeps a catalog alias while reporting an Intl-incompatible runtime", () => {
    const DateTimeFormat = Intl.DateTimeFormat
    const runtime = jest
      .spyOn(Intl, "DateTimeFormat")
      .mockImplementation((locale, options) => {
        if (options?.timeZone === "US/Eastern")
          throw new RangeError("unsupported")
        return new DateTimeFormat(locale, options)
      })

    expect(getTimezoneRecord("US/Eastern")?.id).toBe("US/Eastern")
    expect(isTimezoneRuntimeSupported("US/Eastern")).toBe(false)
    runtime.mockRestore()
  })

  it.each([
    ["UTC", "2026-01-15T00:00:00Z", "UTC+00:00"],
    ["Europe/Paris", "2026-01-15T00:00:00Z", "UTC+01:00"],
    ["Europe/Paris", "2026-07-15T00:00:00Z", "UTC+02:00"],
    ["Asia/Kathmandu", "2026-01-15T00:00:00Z", "UTC+05:45"],
    ["Australia/Adelaide", "2026-07-15T00:00:00Z", "UTC+09:30"],
    ["America/New_York", "2026-01-15T00:00:00Z", "UTC−05:00"],
  ])("formats %s at the supplied instant", (id, instant, expected) => {
    expect(formatTimezoneOffset(id, new Date(instant))).toBe(expected)
  })

  it("formats the offset in force at the instant across a fall-back", () => {
    expect(
      formatTimezoneOffset("Europe/Paris", new Date("2026-10-25T01:30:00Z")),
    ).toBe("UTC+01:00")
  })

  it("does not format unsupported runtime identifiers", () => {
    expect(formatTimezoneOffset("Not/A_Zone", new Date(0))).toBeUndefined()
    expect(isTimezoneRuntimeSupported("Not/A_Zone")).toBe(false)
  })
})
