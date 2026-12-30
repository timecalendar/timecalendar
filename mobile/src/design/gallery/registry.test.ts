import { fireEvent, render } from "@testing-library/react-native"
import { createElement, type ReactNode } from "react"
import type { TestInstance } from "test-renderer"

import { getGalleryEntries } from "@/design/gallery"
import {
  loadFeatureGalleryEntries,
  loadUnreleasedGalleryEntries,
} from "@/features/developer/ui/gallery-entries"
import { usePlatform } from "@/test-support/platform"

import { knownA11yViolations } from "./known-a11y-violations"
import { loadGalleryModules } from "./registry"
import { isGalleryEntryAvailable } from "./stories"
import { GalleryStoryContent } from "./story-content"

const galleryModules = loadGalleryModules()
const galleryEntries = [
  ...getGalleryEntries(),
  ...loadFeatureGalleryEntries(),
  ...loadUnreleasedGalleryEntries(),
]

type HeaderSlot = ((props: object) => ReactNode) | undefined

// Android header actions render in the header slots, so the matrix renders
// them beside the story to check what TalkBack reaches.
jest.mock("expo-router", () => {
  const { createElement: create, Fragment } = jest.requireActual("react")
  const { mockStack } = jest.requireActual("@/test-support/stack-toolbar")
  return {
    router: { push: jest.fn() },
    Stack: {
      // iOS header items render as inspectable views (stack-toolbar.tsx).
      Toolbar: mockStack.Toolbar,
      Screen: ({
        options,
      }: {
        options?: { headerLeft?: HeaderSlot; headerRight?: HeaderSlot }
      }): ReactNode =>
        create(
          Fragment,
          null,
          options?.headerLeft?.({}),
          options?.headerRight?.({}),
        ),
    },
  }
})

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

function duplicates(values: readonly string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index)
}

const ACTIVATION_PROPS = [
  "onClick",
  "onPress",
  "onResponderRelease",
  "onValueChange",
  "onCheckedChange",
  "onSelect",
  "onChange",
] as const

function isActivatable(node: TestInstance): boolean {
  return (
    node.type !== "TextInput" &&
    ACTIVATION_PROPS.some((prop) => typeof node.props[prop] === "function")
  )
}

// Both platforms merge a control's descendants into its one accessibility
// node (SwiftUI Button content, Compose mergeDescendants), so a child's text or
// content description names the control.
function accessibleName(node: TestInstance): string {
  const own = node.props.accessibilityLabel ?? node.props["aria-label"]
  if (typeof own === "string" && own.trim()) return own
  return node.children
    .map((child) => (typeof child === "string" ? child : accessibleName(child)))
    .join(" ")
    .trim()
}

function elementIdentifier(node: TestInstance): string {
  if (node.props.testID) return String(node.props.testID)
  let parent = node.parent
  while (parent && !parent.props.testID) parent = parent.parent
  const kind = String(
    node.props.accessibilityRole ?? node.props.role ?? node.type,
  )
  return `${String(parent?.props.testID)} > ${kind}`
}

function missingSemantics(node: TestInstance): string[] {
  return [
    ...(node.props.accessibilityRole || node.props.role ? [] : ["role"]),
    ...(accessibleName(node) ? [] : ["label"]),
  ]
}

function isCheckedControl(node: TestInstance): boolean {
  return (
    isActivatable(node) &&
    node.props.accessible !== false &&
    missingSemantics(node).length === 0
  )
}

// The buttons inside an adjustable element are for the finger only: a screen
// reader changes the value on the element itself, with swipes up and down.
function isInsideAdjustable(node: TestInstance): boolean {
  let parent = node.parent
  while (parent && parent.props.accessibilityRole !== "adjustable")
    parent = parent.parent
  return (
    parent?.props.accessible === true &&
    typeof parent.props.onAccessibilityAction === "function" &&
    Boolean(parent.props.accessibilityLabel) &&
    Boolean(parent.props.accessibilityValue)
  )
}

// An accessible={false} control is no accessibility node (Expo UI's Android
// MenuView anchor); it passes only when a descendant control carries the
// semantics, or an adjustable element around it, otherwise its activation is
// unreachable to VoiceOver/TalkBack.
function accessibilityViolations(root: TestInstance): string[] {
  const controls = root.queryAll(isActivatable).flatMap((node) => {
    if (node.props.accessible === false) {
      return node.queryAll(isCheckedControl).length || isInsideAdjustable(node)
        ? []
        : [
            `${elementIdentifier(node)} accessible={false} control has no accessible control inside`,
          ]
    }
    const problems = missingSemantics(node)
    return problems.length
      ? [`${elementIdentifier(node)} missing ${problems.join(" and ")}`]
      : []
  })
  const inputs = root
    .queryAll((node) => node.type === "TextInput")
    .filter((node) => !String(node.props.accessibilityLabel ?? "").trim())
    .map((node) => `${elementIdentifier(node)} missing label`)
  return [...controls, ...inputs]
}

function knownViolations(story: string, platform: string): string[] {
  return knownA11yViolations
    .filter((known) => known.story === story && known.platform === platform)
    .map((known) => `${known.element} ${known.problem}`)
}

// A part that measures its room draws its controls after that.
async function giveRoom(root: TestInstance) {
  const waiting = root.queryAll(
    (node) => Boolean(node.props.onLayout) && node.children.length === 0,
  )
  for (const node of waiting) {
    await fireEvent(node, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 372, height: 48 } },
    })
  }
}

describe("gallery registry", () => {
  it("keeps meta ids, titles and story ids unique", () => {
    expect(duplicates(galleryModules.map((m) => m.default.id))).toEqual([])
    expect(duplicates(galleryModules.map((m) => m.default.title))).toEqual([])
    expect(duplicates(galleryEntries.map((entry) => entry.id))).toEqual([])
  })

  it("orders every story export exactly once in its meta", () => {
    for (const module of galleryModules) {
      const exports = Object.keys(module).filter((name) => name !== "default")
      expect([...module.default.stories].sort()).toEqual(exports.sort())
      expect(duplicates(module.default.stories)).toEqual([])
    }
  })

  it("lists known accessibility violations only for stories that run on their platform", () => {
    const orphans = knownA11yViolations
      .filter(
        (known) =>
          !galleryEntries.some(
            (entry) =>
              entry.id === known.story &&
              isGalleryEntryAvailable(entry, known.platform),
          ),
      )
      .map((known) => `${known.story} on ${known.platform}`)
    expect(orphans).toEqual([])
    expect(
      duplicates(
        knownA11yViolations.map(
          (known) => `${known.story} ${known.platform} ${known.element}`,
        ),
      ),
    ).toEqual([])
  })

  it("gives every story a render function or args", () => {
    const incomplete = galleryEntries
      .filter((entry) => !entry.story.render && !entry.story.args)
      .map((entry) => entry.id)
    expect(incomplete).toEqual([])
  })
})

describe.each(["ios", "android"] as const)("gallery stories on %s", (os) => {
  usePlatform(os)

  describe.each(["light", "dark"] as const)("in %s mode", (scheme) => {
    let consoleError: jest.SpyInstance

    beforeEach(() => {
      mockScheme = scheme
      consoleError = jest.spyOn(console, "error")
    })

    afterEach(() => {
      consoleError.mockRestore()
    })

    it.each(
      galleryEntries
        .filter((entry) => isGalleryEntryAvailable(entry, os))
        .map((entry) => [entry.id, entry] as const),
    )(
      "renders %s with accessible controls beyond the known violations",
      async (id, entry) => {
        const view = await render(createElement(GalleryStoryContent, { entry }))
        await giveRoom(view.container)
        expect(consoleError).not.toHaveBeenCalled()
        const violations = accessibilityViolations(view.container)
        const known = knownViolations(id, os)
        expect({
          story: id,
          platform: os,
          unlisted: violations.filter(
            (violation) => !known.includes(violation),
          ),
          stale: known.filter((violation) => !violations.includes(violation)),
        }).toEqual({ story: id, platform: os, unlisted: [], stale: [] })
      },
    )
  })
})
