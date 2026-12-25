import { ApiProperty } from "@nestjs/swagger"

export enum CalendarRefreshProblemStateEnum {
  /** The link of this calendar stopped, and other links of the same site work. */
  LINK_DEAD = "link_dead",
  /** No link of this site works any more. */
  SCHOOL_SILENT = "school_silent",
}

/** Why the classes of a calendar no longer change. Left out while nothing is sure. */
export class CalendarRefreshProblem {
  @ApiProperty({
    enum: CalendarRefreshProblemStateEnum,
    enumName: "CalendarRefreshProblemStateEnum",
  })
  state: CalendarRefreshProblemStateEnum

  /** The last time that this link, or this site when it is silent, gave classes. */
  since: Date

  /**
   * The link still opens and holds no class. That can also be the end of the
   * classes: say it with words that stay true then.
   */
  isEmpty: boolean

  /** A new link can help. False while the school is closed and only waiting helps. */
  needsNewLink: boolean
}
