import type {
  ImportFailure,
  ImportFailureReason,
} from "@timecalendar/client-core/import-recovery"

import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import type { FailedImport } from "@/features/calendar-sources/data"

import { RepairLinkView, type RepairLinkViewProps } from "./repair-link-view"

type Story = GalleryStory<RepairLinkViewProps>

const meta: GalleryMeta<RepairLinkViewProps> = {
  id: "repair-link",
  title: "gallery.repairLink.title",
  component: RepairLinkView,
  stories: [
    "Steps",
    "WhichScreen",
    "SameMistake",
    "LoginCode",
    "Importing",
    "SlowSchool",
    "StillSlow",
    "SchoolOnly",
    "Unknown",
  ],
}

export default meta

const noop = () => undefined

const PAGE = "https://ade.univ-example.fr/direct/index.jsp?data=invented"

const failedImport = (
  reason: ImportFailureReason,
  {
    url = PAGE,
    repeats = 0,
    ...failure
  }: Partial<ImportFailure> & { url?: string; repeats?: number } = {},
): FailedImport => ({
  url,
  failure: { software: null, linkPage: null, ...failure, reason },
  firstFailure: reason,
  failedBefore: repeats,
  repeats,
})

const story = (
  name: GalleryStory["name"],
  failed: FailedImport,
  over: Partial<RepairLinkViewProps> = {},
): Story => ({
  name,
  args: {
    failed,
    assistant: null,
    pending: false,
    isBroken: false,
    onNewLink: noop,
    onTryAgain: noop,
    onOpenPage: noop,
    onAddByHand: noop,
    onSendMessage: noop,
    onReport: noop,
    ...over,
  },
})

const ADE_PAGE: Partial<ImportFailure> = {
  software: "ade_new",
  linkPage: "https://ade.univ-example.fr/portal/",
}
const CALENDAR = "https://planning.univ-example.fr/Telechargements/ical/Edt.ics"

export const Steps = story(
  "gallery.repairLink.story.steps",
  failedImport("ade_page_new", ADE_PAGE),
)

export const WhichScreen = story(
  "gallery.repairLink.story.whichScreen",
  failedImport("login_page", { url: "https://cas.univ-example.fr/login" }),
)

export const SameMistake = story(
  "gallery.repairLink.story.sameMistake",
  failedImport("ade_page_old", { software: "ade_old", repeats: 1 }),
)

export const LoginCode = story(
  "gallery.repairLink.story.loginCode",
  failedImport("login_code", { url: "" }),
  { onScanAgain: noop },
)

export const Importing = story(
  "gallery.repairLink.story.importing",
  failedImport("ade_page_new", ADE_PAGE),
  { pending: true },
)

export const SlowSchool = story(
  "gallery.repairLink.story.slowSchool",
  failedImport("school_not_answering", { url: CALENDAR }),
)

export const StillSlow = story(
  "gallery.repairLink.story.stillSlow",
  failedImport("school_not_answering", { url: CALENDAR, repeats: 1 }),
)

export const SchoolOnly = story(
  "gallery.repairLink.story.schoolOnly",
  failedImport("school_only", { url: CALENDAR }),
)

export const Unknown = story(
  "gallery.repairLink.story.unknown",
  failedImport("unknown", { url: "https://www.univ-example.fr/planning" }),
  { isBroken: true },
)
