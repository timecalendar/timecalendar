// Public repositories that save a school's calendar file again and again, at the
// commits of the research (docs/projects/cloud-sync/research/X02-event-identity).
// The files name teachers: they are never copied into this repository.

export type History = {
  name: string
  url: string
  commit: string
  /** Git paths to read; every calendar file by default. */
  paths?: readonly string[]
  /** Replays one file in `every`. */
  every?: number
}

export type HistoryGroup = {
  system: string
  histories: readonly History[]
  /** What the research measured. A replay above one of these fails. */
  limits: { edits: number; lost: number; wrong: number }
}

export const HISTORY_GROUPS: readonly HistoryGroup[] = [
  {
    system: "Hyperplanning",
    limits: { edits: 62_821, lost: 58, wrong: 0 },
    histories: [
      {
        name: "heb",
        url: "https://github.com/HEB-ESI/horaires-ics",
        commit: "022f5192433539b4aaca6169dd1fa18e9e88e0a7",
        every: 3,
      },
    ],
  },
  {
    system: "ADE",
    limits: { edits: 7718, lost: 0, wrong: 6 },
    histories: [
      {
        name: "metis",
        url: "https://github.com/medialab/metis-calendars",
        commit: "3d795035e0f749171a2d4bad069da7e98427893e",
      },
      {
        name: "isorez",
        url: "https://github.com/OscarIsorez/Timetable",
        commit: "a565db8b1da12f8110364ca42269b00f18192ab4",
      },
      {
        name: "magloire",
        url: "https://github.com/Magloire07/ade",
        commit: "b47953fc9b64129f5c33515af749774faf2891b9",
      },
      {
        name: "ent",
        url: "https://github.com/llclarall/ENT",
        commit: "ba9ee83b92531891ab526e2c94570137cd7d4dfa",
      },
      {
        name: "nezzeur",
        url: "https://github.com/nezzeur/edt",
        commit: "825af0dd95668a8c568f1452081bd0cd95290581",
      },
    ],
  },
  {
    system: "CELCAT, one group",
    limits: { edits: 1024, lost: 0, wrong: 0 },
    histories: [
      {
        name: "lianil",
        url: "https://github.com/LianilVIII/celcat_calendar",
        commit: "43ecf4927ac20f8af3bcd86ad4a6df847638c2a3",
      },
    ],
  },
  {
    system: "CELCAT, parallel groups",
    limits: { edits: 1901, lost: 50, wrong: 60 },
    histories: [
      {
        name: "r0edt",
        url: "https://github.com/R0R033/edt",
        commit: "d53d2ad069b6431ab5d67b173fca41b100ef80f1",
        paths: ["edt.ics"],
      },
    ],
  },
]
