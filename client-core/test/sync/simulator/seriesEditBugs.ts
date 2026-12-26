import type { Bug } from "./bugs"

// What could go wrong when a student changes the dates of a series: in the records that
// `planSeriesEdit` writes, and in what an app does with them. Each one is found by a
// script of `seriesEditCases.ts`, `seriesPlanCases.ts`, `seriesCutCases.ts`,
// `seriesHiddenCases.ts`, `seriesAcceptedCases.ts`, `seriesRareCases.ts`,
// `neverSetCases.ts` or `freedDayCases.ts`.

const PLAN = "src/events/seriesPlan.ts"
const TYPED = "src/events/typedChange.ts"
const WRITES = "src/events/seriesWrites.ts"
const QUESTION = "src/events/seriesQuestion.ts"
const FAMILIES = "src/events/families.ts"
const LEAVING = "src/events/leavingPart.ts"
const APP = "test/sync/simulator/plannedEdits.ts"
const WORLD = "test/sync/simulator/world.ts"

const KEPT_BESIDE = "else if (!partOf && isKeptBeside(event, context))"

type Patch = Bug["patches"][number]
const bug = (name: string, what: string, ...patches: Patch[]): Bug => ({
  name,
  what,
  research: [],
  patches,
})

export const SERIES_EDIT_BUGS: readonly Bug[] = [
  // --- A date that becomes an event of its own ---
  bug("repeatNotSaid", "a changed date does not say that it does not repeat", [
    WRITES,
    "      repeat: null,\n    }\n",
    "      repeat: undefined as never,\n    }\n",
  ]),
  bug(
    "dateNotHidden",
    "a changed date shows beside the one that the series still gives",
    [
      WRITES,
      "    this.#writes.push(...this.#hide(date))\n    return id\n",
      "    return id\n",
    ],
  ),
  bug(
    "deletedDateNotSaid",
    "the deletion of a changed date does not say again that its date is hidden",
    [
      WRITES,
      "    this.#writes.push(this.#setMark(date, false), this.#setMark(date, true))\n",
      "",
    ],
  ),
  bug(
    "sharedDateNotSaid",
    "the deletion of a date that two parts give does not say again that it is hidden",
    [
      PLAN,
      "if (hidden) writes.hideLeftDate(hidden)\n    // That",
      "if (hidden) writes.hideDate(hidden)\n    // That",
    ],
  ),
  bug(
    "sharedStartNotSaid",
    "a date that two parts give begins to repeat, and does not say again that it is hidden",
    [
      PLAN,
      "if (hidden) writes.hideLeftDate(hidden)\n    writes.keep",
      "if (hidden) writes.hideDate(hidden)\n    writes.keep",
    ],
  ),
  bug(
    "jamaisShowsLaterPart",
    '"Jamais" on the first series shows a date that was deleted in the part after it',
    [PLAN, " && number <= series.last && !isHeld(day)", " && !isHeld(day)"],
  ),
  bug(
    "undoShowsDate",
    "to take back the deletion of a changed date shows the one of the series too",
    [
      WRITES,
      "    this.#writes.push(this.#setMark(date, false), this.#setMark(date, true))\n",
      `    this.#writes.push(this.#setMark(date, false))
    this.#add(this.#setMark(date, true), () => [this.#setMark(date, false)])
`,
    ],
  ),
  bug(
    "copySentAsTyped",
    "the copy of the series in a changed date counts as typed there",
    [
      WRITES,
      '      record: id,\n      by: "repair",',
      '      record: id,\n      by: "student",',
    ],
  ),
  bug(
    "dayStaysHidden",
    'a changed date is deleted beside the one that "Jamais" kept, and its day stays hidden',
    [PLAN, KEPT_BESIDE, "else if (false as boolean)"],
  ),
  bug(
    "movedStaysHidden",
    'only a changed date of the same day counts as beside the one that "Jamais" kept',
    [
      PLAN,
      "[date.day, dayOfStart(event)].includes(dayOfStart(one))",
      "dayOfStart(event) === dayOfStart(one)",
    ],
  ),
  bug(
    "partStaysHidden",
    'only the first series can have a date that "Jamais" kept beside a changed one',
    [
      PLAN,
      "    return isSame(readDateOf(one.partOf), date)\n",
      "    return false\n",
    ],
  ),
  bug("dayAlwaysFreed", "a changed date is deleted, and its day shows again", [
    PLAN,
    KEPT_BESIDE,
    "else if (!partOf)",
  ]),
  bug(
    "deletedDatesFreed",
    "the deletion of a series shows its deleted dates again too",
    [
      PLAN,
      "  writes.showDates(series.family, (name) => days.has(name))\n  // Before",
      "  writes.showDates(series.family, () => days !== null)\n  // Before",
    ],
  ),
  bug(
    "seriesForgottenAlone",
    "a date that is changed again alone is no longer of its series",
    [
      PLAN,
      'writes.changeEvent(own, typed, "student")',
      'writes.changeEvent(own, { ...typed, partOf: null }, "student")',
    ],
  ),
  bug(
    "newNameNotTyped",
    "the name that a changed date gets when all go to other days does not count as typed",
    [
      PLAN,
      '{ ...texts, time: onForm, ...(partOf && { partOf }) },\n      "student",\n    )',
      '{ ...texts, time: onForm },\n      "student",\n    )\n    if (partOf) writes.changeEvent(own, { partOf }, "repair")',
    ],
  ),
  bug(
    "seriesForgottenLeaving",
    "a part leaves another one of the same day, without its changed date",
    [
      LEAVING,
      "fields: { partOf: isOwn(date.event) ? nameIn(date.day) : null }",
      "fields: { partOf: null }",
    ],
  ),
  bug("deletedIdTaken", "a changed date takes the id of one that was deleted", [
    WRITES,
    "const id = isTaken ? this.#ids.newId() : computed",
    "const id = computed",
  ]),
  bug("idForgotten", "nothing says that the id of a deleted date was used", [
    WRITES,
    "    if (this.#made.has(record)) return\n",
    "    if (record) return\n",
  ]),
  bug(
    "firstTasksLeft",
    "the tasks of the first date stay on the series when it becomes an event",
    [WRITES, "    if (hasTasks) this.moveTasks(copy.id, id)\n", ""],
  ),
  // --- The dates that follow their series ---
  bug(
    "datesDoNotFollow",
    "a new title of the series is not the one of its changed dates",
    [
      PLAN,
      "      writes.changeEvent(\n        event,\n",
      "      if (texts.title === undefined) writes.changeEvent(\n        event,\n",
    ],
  ),
  bug(
    "datesLoseTheirs",
    "a changed date takes the new title of its series in the place of its own",
    [
      PLAN,
      "texts[name] !== undefined && isSame(event[name], series.event[name])",
      "texts[name] !== undefined",
    ],
  ),
  bug(
    "datesLoseTheirHour",
    "a changed date takes the new hour of its series in the place of its own",
    [
      TYPED,
      "return before && after && isSameTime(event.time, before)",
      "return before && after",
    ],
  ),
  bug(
    "followingIsTyped",
    "what a changed date takes from its series counts as typed there",
    [
      PLAN,
      '        followSeries(event, name, { series, next, texts }),\n        "repair",',
      '        followSeries(event, name, { series, next, texts }),\n        "student",',
    ],
  ),
  // --- The following dates ---
  bug("partOfPart", "a part of a part names the second one as its family", [
    PLAN,
    "      partOf: nameIn(series, startOf(next)),\n    })\n",
    "      partOf: { event: series.event.id, day: startOf(next) },\n    })\n",
  ]),
  bug("partWithoutName", "a part does not say which series it continues", [
    PLAN,
    "      partOf: nameIn(series, startOf(next)),\n    })\n",
    "      partOf: null,\n    })\n",
  ]),
  bug(
    "partTasksLeft",
    "the tasks of a series stay on it when a part takes the date that shows them",
    [
      PLAN,
      "    if (isAboutTasks(opened, answer))\n      writes.moveTasks(series.event.id, id, false)\n",
      "",
    ],
  ),
  bug(
    "previousNotEnded",
    "the dates of a part come back in the series before it when the part goes",
    [PLAN, "    endBefore(series, start, context)\n}", "    void series\n}"],
  ),
  bug(
    "neverIsNotAnEnd",
    "Jamais on a later date makes it an event, and the series goes on",
    [
      PLAN,
      "    if (hasBefore(opened)) {\n      endBefore(series, day, context)\n",
      "    if (hasBefore(opened)) {\n",
    ],
  ),
  bug(
    "followingStay",
    "the changed dates stay when the following ones are deleted",
    [
      PLAN,
      "  writes.showDates(series.family, (name) => days.has(name))\n  for (const { event } of changed) writes.deleteEvent(event)\n",
      "  writes.showDates(series.family, (name) => days.has(name))\n",
    ],
  ),
  bug("allStay", "the changed dates stay when all the dates are deleted", [
    PLAN,
    "  deleteSeries(series, context)\n  for (const { event } of changed) writes.deleteEvent(event)\n",
    "  deleteSeries(series, context)\n",
  ]),
  bug(
    "deletedStayHidden",
    "a date stays hidden when its event goes with the following ones",
    [
      PLAN,
      "  writes.showDates(series.family, (name) => days.has(name))\n  for",
      "  for",
    ],
  ),
  bug("deletedTasksShow", "the tasks of a deleted date go to the next one", [
    PLAN,
    '  if (isAboutTasks(opened, "this")) writes.deleteTasks(series.event.id)\n',
    "",
  ]),
  // --- An event that starts to repeat, and two parts of one day ---
  bug(
    "familyNotNew",
    "a series that repeats again has the name of the one before, with its dates",
    [
      PLAN,
      "  return isNamed ? { event: ids.newId(), day: from } : null\n",
      "  return isNamed && ids === null ? { event: id, day: from } : null\n",
    ],
  ),
  bug(
    "sameDayStays",
    "two parts of the same day stay in one family when one of them changes",
    [
      LEAVING,
      "of partsToLeave(found.opened, found.all)) {",
      "of partsToLeave(found.opened, found.all).slice(0, 0)) {",
    ],
  ),
  bug(
    "onePartLeaves",
    "of two parts of the same day, only the one that changes leaves the family",
    [
      LEAVING,
      "if (!canAllLeave && series.event.id !== family) return",
      "if (series.event.id !== family) return",
    ],
  ),
  bug(
    "leavingIsTyped",
    "the end that a part takes when it leaves its family counts as typed",
    [
      PLAN,
      'writes.changeEvent(step.event, step.fields, "repair")',
      'writes.changeEvent(step.event, step.fields, "student")',
    ],
  ),
  bug(
    "sharedDateGiven",
    "a changed date that two parts give is a date of the first one",
    [
      FAMILIES,
      "const [owner, other] = own.filter((one) => gives(one, day))\n",
      `const [owner, other] = own
        .filter((one) => gives(one, day))
        .toSorted((a, b) => (a.event.id < b.event.id ? -1 : 1))
        .slice(0, 1)
`,
    ],
  ),
  // --- What the student did not type is read again ---
  bug("formReadOnce", "a save gives back the hour of when the form opened", [
    TYPED,
    "  if (isSameTime(now, before)) return form\n",
    "  if (now) return form\n",
  ]),
  bug("typedDayIsAMove", "the day that was typed counts from the new one", [
    TYPED,
    "(isDayTyped ? typed.shown.day : from) * DAY_MS",
    "(from + typed.days) * DAY_MS",
  ]),
  bug(
    "repeatsOnNewDay",
    "an event that moved elsewhere starts to repeat on that day",
    [
      TYPED,
      "const from = isDayKept ? typed.shown.day : day",
      "const from = isDayKept ? day : day",
    ],
  ),
  bug(
    "changedDateGoesBack",
    "a new repetition takes a changed date back to the day of the form",
    [
      TYPED,
      "isRepetitionNew && !isDayTyped && !(opened.series && opened.own)",
      "isRepetitionNew && !isDayTyped",
    ],
  ),
  bug("lengthOfForm", "a save gives back the length of when the form opened", [
    TYPED,
    "typed.isLengthChanged ? saved : now",
    "saved",
  ]),
  // --- The undo ---
  bug("undoLeavesHidden", "the undo of a deleted date leaves it hidden", [
    WRITES,
    "this.#add(write, () => [this.#setMark(date, false)])",
    "this.#add(write, () => [this.#setMark(date, true)])",
  ]),
  bug(
    "undoShowsTwice",
    "the undo of a deletion does not hide the date again, and it shows twice",
    [
      WRITES,
      "  showDates(family: string, isShown: (day: Day) => boolean) {\n    for (const { date, hidden } of this.#content.marks)\n      if (hidden && date.event === family && isShown(date.day))\n        this.#add(this.#setMark(date, false), () => [this.#setMark(date, true)])\n",
      "  showDates(family: string, isShown: (day: Day) => boolean) {\n    for (const { date, hidden } of this.#content.marks)\n      if (hidden && date.event === family && isShown(date.day))\n        this.#add(this.#setMark(date, false), () => [])\n",
    ],
  ),
  bug(
    "undoLosesFamily",
    "a series that an undo makes again does not say its family",
    [WRITES, "            ...(partOf && !event.partOf && { partOf }),\n", ""],
  ),
  bug("undoWithoutTasks", "an event that an undo makes again has no tasks", [
    WRITES,
    "        ...this.#makeTasksAgain(event.id, record),\n",
    "",
  ]),
  bug("undoOutOfOrder", "an undo writes its records in the order of the edit", [
    WRITES,
    "[...this.#undos].reverse()",
    "[...this.#undos]",
  ]),
  // --- The order of the records: what another device shows in between ---
  bug("markFirst", "the mark that hides a date goes before its changed date", [
    WRITES,
    '    this.#writes.push({\n      do: "create",\n      kind: "personalEvent",\n      record: id,\n      by: "repair",\n',
    '    this.#writes.push(...this.#hide(date), {\n      do: "create",\n      kind: "personalEvent",\n      record: id,\n      by: "repair",\n',
  ]),
  bug("datesFirst", "the changed dates are deleted before their series", [
    PLAN,
    "  deleteSeries(series, context)\n  for (const { event } of changed) writes.deleteEvent(event)\n",
    "  for (const { event } of changed) writes.deleteEvent(event)\n  deleteSeries(series, context)\n",
  ]),
  bug(
    "previousLast",
    "a part is deleted before the series before it ends",
    [
      PLAN,
      "  endPrevious(series.family, startOf(series), context)\n  // The series before",
      "  deleteSeries(series, context)\n  endPrevious(series.family, startOf(series), context)\n  // The series before",
    ],
    [
      PLAN,
      "  deleteSeries(series, context)\n  for (const { event } of changed)",
      "  for (const { event } of changed)",
    ],
  ),
  bug(
    "leavesFirst",
    "a part leaves its family before the series before it ends",
    [
      LEAVING,
      "    ...[...hidden].sort()",
      "    { event, fields: { partOf: null } },\n    ...[...hidden].sort()",
    ],
    [
      LEAVING,
      "    { event, fields: { repeat } },\n    { event, fields: { partOf: null } },\n",
      "    { event, fields: { repeat } },\n",
    ],
  ),
  // --- What an app does ---
  bug(
    "decidedBefore",
    "an app decides what to write with what it read before the question",
    [
      WORLD,
      "      const question = ask(await read(), form)\n",
      "      const early = await read()\n      const question = ask(early, form)\n",
    ],
    [
      WORLD,
      "const planned = plan(records, form, how, this.#newId)",
      "const planned = plan(early, form, how, this.#newId)",
    ],
  ),
  bug(
    "repairsAreTyped",
    "an app sends what follows a series as if the student had typed it",
    [
      APP,
      "    ...(isRepair && { isRepair }),\n",
      "    ...(isRepair && !kind && { isRepair }),\n",
    ],
  ),
  bug(
    "undoneElsewhere",
    "an app takes an edit back after another device changed the same dates",
    [
      APP,
      "  if (isAboutDates && !isInPlace) return null\n",
      "  void isInPlace\n",
    ],
  ),
  bug("undoneOverOthers", "an undo takes the title of another device away", [
    APP,
    "    if (kept.length > 0)\n      edits.push({ ...edit, fields: Object.fromEntries(kept) })\n",
    "    if (kept.length > 0) edits.push(edit)\n",
  ]),
  // --- What another device typed on a date that is taken away ---
  bug("lastOffersFollowing", "the last date offers the following ones", [
    QUESTION,
    'offered.filter((answer) => !isLast || answer === "all")',
    "offered.filter(() => true)",
  ]),
  bug(
    "startsNextWeek",
    "an event that starts to repeat leaves its first date to a new event",
    [
      PLAN,
      "    fields.repeat = first.repeat\n",
      `    const { id, ...own } = event
    writes.moveTasks(
      id,
      writes.createSeries({ ...own, ...fields, repeat: null, partOf: null }),
    )
    const later = (at: string) =>
      new Date(Date.parse(at) + 6048e5).toISOString()
    const from = later(first.repeat.from).slice(0, 10) as never
    const { endsAt } = first.time as never
    startsAt = new Date(later(startsAt as never))
    fields.time = {
      startsAt: startsAt.toISOString(),
      endsAt: later(endsAt),
    } as never
    fields.repeat = { ...first.repeat, from }
`,
    ],
  ),
  bug(
    "laterTakesTasks",
    "the tasks of the first date go to any date that becomes an event",
    [
      WRITES,
      "    if (hasTasks) this.moveTasks(copy.id, id)\n",
      "    void hasTasks\n    this.moveTasks(copy.id, id)\n",
    ],
  ),
  // --- What nobody ever set, and what a student emptied ---
  bug("copySaysEmptied", "a copy says that a student emptied what nobody set", [
    WRITES,
    "SeriesEvent): SeriesEventFields =>\n  fields\n",
    "SeriesEvent): SeriesEventFields => ({ description: null, exam: null, ...fields })\n",
  ]),
  bug(
    "copyForgetsEmptied",
    "a copy does not say that a student emptied a field",
    [
      WRITES,
      "SeriesEvent): SeriesEventFields =>\n  fields\n",
      "SeriesEvent): SeriesEventFields =>\n  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null)) as never\n",
    ],
  ),
  bug(
    "emptiedKept",
    "a changed date with an emptied note does not take the one of all",
    [
      PLAN,
      "isSame(event[name], series.event[name])",
      "event[name] === series.event[name]",
    ],
  ),
  bug("firstTextStays", "an undo leaves a first note where it is", [
    WRITES,
    "[name, from[name] ?? null]",
    "[name, from[name]]",
  ]),
]
