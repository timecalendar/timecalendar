import { ApiProperty } from "@nestjs/swagger"

/**
 * Why a link gave no calendar. The apps show their own words for each, and an
 * app that does not know one shows its general words. It is also a metric
 * label: never rename one, and keep the list fixed.
 */
export enum ImportFailureReason {
  /** The page of a timetable, not its link. */
  AdePageNew = "ade_page_new",
  AdePageOld = "ade_page_old",
  CelcatPage = "celcat_page",
  HyperplanningPage = "hyperplanning_page",
  YpareoPage = "ypareo_page",
  LoginPage = "login_page",
  /** A code that opens the account of the student. */
  LoginCode = "login_code",
  Empty = "empty",
  NotALink = "not_a_link",
  TwoLinks = "two_links",
  /** Copied before ADE wrote the link. */
  AdeLinkTooEarly = "ade_link_too_early",
  CutLink = "cut_link",
  NothingSelected = "nothing_selected",
  Document = "document",
  GuideExample = "guide_example",
  /** The link opens something else than a calendar. */
  NotACalendar = "not_a_calendar",
  /** No site has this name, or it is not on the internet. */
  UnknownSite = "unknown_site",
  /** The school does not know this link, or refuses it. */
  LinkRefused = "link_refused",
  NoClasses = "no_classes",
  SchoolNotAnswering = "school_not_answering",
  SchoolClosed = "school_closed",
  /** The school gives no link that works. */
  SchoolOnly = "school_only",
  Unknown = "unknown",
}

/** The software behind a link. The one of ADE decides which steps to show. */
export enum TimetableSoftware {
  /** Both versions write the same links: ask the student which screen is theirs. */
  Ade = "ade",
  AdeNew = "ade_new",
  AdeOld = "ade_old",
  Celcat = "celcat",
  Hyperplanning = "hyperplanning",
  Ypareo = "ypareo",
}

export class ImportFailure {
  @ApiProperty({
    enum: ImportFailureReason,
    enumName: "ImportFailureReason",
    description:
      "Why the link gave no calendar. New reasons can appear: treat one you do not know as `unknown`.",
  })
  reason: ImportFailureReason

  @ApiProperty({
    enum: [...Object.values(TimetableSoftware), null],
    nullable: true,
    type: String,
    description: "The software of the school, when the link tells it.",
  })
  software: TimetableSoftware | null

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The page of the school where the student finds the right link, when the pasted link tells it.",
  })
  linkPage: string | null
}

/** The answer to a link that gave no calendar. */
export class ImportFailureRep {
  @ApiProperty()
  statusCode: number

  @ApiProperty({
    oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
    description: "For developers. A list when the request itself is not valid.",
  })
  message: string | string[]

  @ApiProperty({ required: false })
  error?: string

  @ApiProperty({
    required: false,
    description: "Missing when the request itself is not valid.",
  })
  importFailure?: ImportFailure
}
