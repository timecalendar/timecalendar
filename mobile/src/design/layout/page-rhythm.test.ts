import { StyleSheet } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { PageRhythm, Spacing } from "@/theme"

import { pageBlockStyle, pageContentInsets } from "./page-rhythm"

describe("PageRhythm", () => {
  it("sets blocks further apart than a title from its card", () => {
    // Gestalt proximity: a section title or footer belongs to its own card,
    // so it must sit closer to that card than sections sit to each other.
    const { sectionGap, sectionHeaderGap, sectionFooterGap } = PageRhythm
    expect(sectionGap).toBeGreaterThan(sectionHeaderGap.ios)
    expect(sectionGap).toBeGreaterThan(sectionHeaderGap.default)
    expect(sectionGap).toBeGreaterThan(sectionFooterGap)
  })

  it("draws every gap from the spacing scale", () => {
    const scale = new Set<number>([
      ...Object.values(Spacing),
      Spacing.one + Spacing.half,
    ])
    for (const value of [
      PageRhythm.contentTop,
      PageRhythm.contentTopLargeTitle,
      PageRhythm.contentBottom,
      PageRhythm.sectionGap,
      PageRhythm.sectionHeaderGap.ios,
      PageRhythm.sectionHeaderGap.default,
      PageRhythm.sectionFooterGap,
    ]) {
      expect(scale).toContain(value)
    }
  })
})

describe.each(["ios", "android"] as const)("pageContentInsets on %s", (os) => {
  usePlatform(os)

  it("pads a page below a compact navigation bar", () => {
    expect(StyleSheet.flatten(pageContentInsets())).toEqual({
      paddingTop: PageRhythm.contentTop,
      paddingBottom: PageRhythm.contentBottom,
    })
  })

  it("tightens the top below an iOS large title only", () => {
    expect(StyleSheet.flatten(pageContentInsets("largeTitle"))).toEqual({
      paddingTop:
        os === "ios" ? PageRhythm.contentTopLargeTitle : PageRhythm.contentTop,
      paddingBottom: PageRhythm.contentBottom,
    })
  })

  it("stands an opening block one section gap above what follows", () => {
    expect(StyleSheet.flatten(pageBlockStyle)).toEqual({
      marginBottom: PageRhythm.sectionGap,
    })
  })
})
