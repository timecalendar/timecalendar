import { all, type Case, offersNothing, sync } from "./cases"
import {
  first,
  inBothOrders,
  laptop,
  meets,
  phone,
  plain,
  remove,
  save,
  shows,
  task,
  weekly,
} from "./seriesEditScripts"

// An event with a task becomes weekly, so its first date and the series are one event for
// the account. One device deletes that date, and another one gives it a title. The date
// stays, and its task goes without an offer: edge case 130, accepted. A repair of it must
// change these two scripts.
export const GONE_DATES: readonly Case[] = inBothOrders(
  "the first date goes with its task here, and gets a title there",
  {
    laptop: [
      task(laptop, first, "Racket"),
      save(laptop, first, 0, weekly),
      sync(laptop),
      sync(phone),
      remove(laptop, first, "this"),
    ],
    phone: [save(phone, first, "this", { title: "Match" })],
  },
  all(
    shows(
      "10-08 18:00 Match",
      "10-15 18:00 Club",
      "10-22 18:00 Club",
      "10-29 18:00 Club",
      "11-05 18:00 Club",
    ),
    meets("dateKept"),
    offersNothing(laptop),
    offersNothing(phone),
  ),
  laptop,
  plain,
)
