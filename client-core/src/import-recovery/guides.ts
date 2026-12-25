/** The steps to the calendar link, one guide per screen a student can have. */
export const LINK_GUIDES = [
  "ade_share",
  "ade_export",
  "hyperplanning",
  "celcat_mail",
  "ypareo",
  "other",
] as const

export type LinkGuide = (typeof LINK_GUIDES)[number]

/** The files of `pictures/`. */
export type GuidePicture =
  | "ade-share"
  | "ade-copy"
  | "ade-export"
  | "ade-generate"
  | "hyperplanning"
  | "celcat-mail"
  | "ypareo"
  | "other"
  | "screen-ade-share"
  | "screen-ade-export"
  | "screen-hyperplanning"
  | "screen-celcat"
  | "screen-celcat-list"
  | "screen-ypareo"

/** The colour of the numbers in the pictures: the steps have the same ones. */
export const PICTURE_MARK_COLOR = "#c81e42"

/** The pictures are 800 wide and most are 500 high: these are cut to what matters. */
const PICTURE_HEIGHTS: Partial<Record<GuidePicture, number>> = {
  "ade-share": 330,
  "ade-copy": 390,
  "ade-export": 320,
  "ade-generate": 472,
  other: 330,
}

export const pictureSize = (picture: GuidePicture) => ({
  width: 800,
  height: PICTURE_HEIGHTS[picture] ?? 500,
})

type GuideScreens = {
  /** The whole screen, to recognise it. Null for "another site". */
  screen: GuidePicture | null
  /** The spots to press. Their numbers are those of the steps. */
  pictures: readonly GuidePicture[]
  /** What the right link holds, in the order it is written. */
  linkHolds: string | null
}

const ADE_LINK = "/jsp/custom/modules/plannings/"

export const GUIDE_SCREENS: Readonly<Record<LinkGuide, GuideScreens>> = {
  ade_share: {
    screen: "screen-ade-share",
    pictures: ["ade-share", "ade-copy"],
    linkHolds: ADE_LINK,
  },
  ade_export: {
    screen: "screen-ade-export",
    pictures: ["ade-export", "ade-generate"],
    linkHolds: ADE_LINK,
  },
  hyperplanning: {
    screen: "screen-hyperplanning",
    pictures: ["hyperplanning"],
    linkHolds: "/Telechargements/ical/",
  },
  celcat_mail: {
    screen: "screen-celcat",
    pictures: ["celcat-mail"],
    linkHolds: ".ics",
  },
  ypareo: {
    screen: "screen-ypareo",
    pictures: ["ypareo"],
    linkHolds: null,
  },
  other: {
    screen: null,
    pictures: ["other"],
    linkHolds: null,
  },
}

/**
 * The guides of the server that share a name, with the screen that tells one
 * from the other. Students do not know which ADE or which Celcat they have.
 */
const GUIDE_VARIANTS = {
  ade: [
    { slug: "ade-share", screen: "screen-ade-share" },
    { slug: "ade-export", screen: "screen-ade-export" },
  ],
  celcat: [
    { slug: "celcat-mail", screen: "screen-celcat" },
    { slug: "celcat-list", screen: "screen-celcat-list" },
  ],
} as const satisfies Record<
  string,
  readonly { slug: string; screen: GuidePicture }[]
>

export type GuideVariant =
  (typeof GUIDE_VARIANTS)[keyof typeof GUIDE_VARIANTS][number]

/** The guides that share the name of this one. None when the name is enough. */
export function guideVariants(slug: string): readonly GuideVariant[] {
  for (const [name, variants] of Object.entries(GUIDE_VARIANTS))
    if (slug === name || variants.some((variant) => variant.slug === slug))
      return variants
  return []
}
