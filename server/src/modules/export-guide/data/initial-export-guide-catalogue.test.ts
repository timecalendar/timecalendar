import {
  createInitialExportGuideCatalogue,
  resolveInitialExportGuideAssetOrigin,
} from "modules/export-guide/data/initial-export-guide-catalogue"

describe("createInitialExportGuideCatalogue", () => {
  it.each(["fr", "en"] as const)(
    "lists one ADE and one Celcat in %s, and keeps their screens apart",
    (locale) => {
      const { providers } = createInitialExportGuideCatalogue(locale)
      const slugs = (selectable: boolean) =>
        providers
          .filter((provider) => provider.selectable === selectable)
          .map(({ slug }) => slug)
      expect(slugs(true)).toEqual(["ade", "hplanning", "celcat", "generic"])
      expect(slugs(false)).toEqual([
        "ade-share",
        "ade-export",
        "celcat-mail",
        "celcat-list",
      ])
      expect(new Set(providers.map(({ label }) => label)).size).toBe(4)
    },
  )
})

describe("resolveInitialExportGuideAssetOrigin", () => {
  it.each(["not-a-url", "://missing-scheme"])(
    "rejects malformed origin %s",
    (origin) => {
      expect(() => resolveInitialExportGuideAssetOrigin(origin)).toThrow(
        "asset_origin",
      )
    },
  )

  it.each(["http://assets.example.com", "ftp://assets.example.com"])(
    "rejects non-HTTPS origin %s",
    (origin) => {
      expect(() => resolveInitialExportGuideAssetOrigin(origin)).toThrow(
        "asset_origin",
      )
    },
  )

  it("returns the normalized configured HTTPS origin", () => {
    expect(
      resolveInitialExportGuideAssetOrigin("https://assets.example.com/"),
    ).toBe("https://assets.example.com")
  })
})
