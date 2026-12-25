import adeShareCopy from "@timecalendar/client-core/pictures/ade-copy.png"
import adeShare from "@timecalendar/client-core/pictures/ade-share.png"
import celcatMail from "@timecalendar/client-core/pictures/celcat-mail.png"
import adeShareScreen from "@timecalendar/client-core/pictures/screen-ade-share.png"
import adeSelectGroups from "@/modules/assistant/assets/images/ade/ade_schema.png"
import adeExportIcon from "@/modules/assistant/assets/images/ade/export_icon.png"
import adeExportPopup from "@/modules/assistant/assets/images/ade/export_popup.png"
import adeExportUrl from "@/modules/assistant/assets/images/ade/export_url.png"
import celcatExportIcal from "@/modules/assistant/assets/images/celcat/export_ical.png"
import celcatSelectGroups from "@/modules/assistant/assets/images/celcat/select_groups.png"
import celcatSelectWeeks from "@/modules/assistant/assets/images/celcat/select_weeks.png"
import genericShowCalendar from "@/modules/assistant/assets/images/generic/show_calendar.png"
import hplanningExportIcon from "@/modules/assistant/assets/images/hplanning/export_icon.png"
import hplanningExportPopup from "@/modules/assistant/assets/images/hplanning/export_popup.png"
import type { GuideStep } from "@/modules/guides/components/GuideStepsListUI"

export type ImportGuideName = "ade" | "celcat" | "hplanning" | "generic"

/** The steps of each screen, when two share the name of the software. */
type ScreenSteps = Partial<Record<string, readonly GuideStep[]>>

export type ImportGuideConfig = {
  id: ImportGuideName
  lightPlate: string
  darkPlate: string
  steps: readonly GuideStep[] | ScreenSteps
}

export const IMPORT_GUIDES: readonly [
  ImportGuideConfig,
  ...ImportGuideConfig[],
] = [
  {
    id: "ade",
    lightPlate: "#8DC8FF",
    darkPlate: "#162E4A",
    steps: {
      "ade-share": [
        {
          key: "steps.adeShare.selectGroups",
          image: adeShareScreen,
          hasLegend: true,
        },
        { key: "steps.adeShare.share", image: adeShare, hasLegend: true },
        {
          key: "steps.adeShare.copyLink",
          image: adeShareCopy,
          hasLegend: true,
        },
      ],
      "ade-export": [
        {
          key: "steps.ade.selectGroups",
          image: adeSelectGroups,
          hasLegend: true,
        },
        { key: "steps.ade.export", image: adeExportIcon, hasLegend: true },
        { key: "steps.ade.configure", image: adeExportPopup, hasLegend: true },
        { key: "steps.ade.copyUrl", image: adeExportUrl, hasLegend: true },
      ],
    },
  },
  {
    id: "celcat",
    lightPlate: "#E8A2F1",
    darkPlate: "#331E3E",
    steps: {
      "celcat-mail": [
        { key: "steps.celcatMail.request", image: celcatMail, hasLegend: true },
        {
          key: "steps.celcatMail.copyLink",
          image: celcatMail,
          hasLegend: true,
        },
      ],
      "celcat-list": [
        {
          key: "steps.celcat.selectGroup",
          image: celcatSelectGroups,
          hasLegend: true,
        },
        {
          key: "steps.celcat.selectWeeks",
          image: celcatSelectWeeks,
          hasLegend: true,
        },
        {
          key: "steps.celcat.copyIcs",
          image: celcatExportIcal,
          hasLegend: true,
        },
      ],
    },
  },
  {
    id: "hplanning",
    lightPlate: "#A9EB9C",
    darkPlate: "#173320",
    steps: [
      {
        key: "steps.hplanning.export",
        image: hplanningExportIcon,
        hasLegend: true,
      },
      {
        key: "steps.hplanning.configure",
        image: hplanningExportPopup,
        hasLegend: true,
      },
    ],
  },
  {
    id: "generic",
    lightPlate: "#FFE15A",
    darkPlate: "#332A0E",
    steps: [
      {
        key: "steps.generic.show",
        image: genericShowCalendar,
        hasLegend: true,
      },
      { key: "steps.generic.export" },
      { key: "steps.generic.copyUrl" },
    ],
  },
]

const isOneScreen = (
  steps: ImportGuideConfig["steps"],
): steps is readonly GuideStep[] => Array.isArray(steps)

/** The steps to show, or null while the student has not said which screen is theirs. */
export const stepsOf = (
  { steps }: ImportGuideConfig,
  screen: string | null,
): readonly GuideStep[] | null => {
  if (isOneScreen(steps)) return steps
  return (screen && steps[screen]) || null
}
