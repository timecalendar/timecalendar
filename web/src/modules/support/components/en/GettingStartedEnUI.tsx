import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { StepsUI } from "@/modules/support/components/StepsUI"
import { SUPPORT_SECTIONS } from "@/modules/support/constants"

const sections = SUPPORT_SECTIONS.en

/** Importing a timetable. */
export function GettingStartedEnUI() {
  return (
    <>
      <SectionUI id="import" title={sections[0].title}>
        <p>
          TimeCalendar needs no account and no password. On first launch, the
          app walks you to your timetable.
        </p>
        <SubHeadingUI>Your school is listed</SubHeadingUI>
        <StepsUI>
          <li>
            Swipe through the welcome pages (or tap{" "}
            <AppLabelUI>Skip</AppLabelUI>).
          </li>
          <li>Search for your school or university by name and pick it.</li>
          <li>
            Pick one or more groups (year, class, lab group…) and confirm. Your
            timetable appears in the Calendar tab.
          </li>
        </StepsUI>
        <SubHeadingUI>Your school isn’t listed</SubHeadingUI>
        <StepsUI>
          <li>
            In the school list, tap{" "}
            <AppLabelUI>I can’t find my school</AppLabelUI> and type its name.
          </li>
          <li>
            Follow the <AppLabelUI>Export guide</AppLabelUI>: choose the service
            your school uses (its student portal or timetable software) and
            follow the steps to get your calendar link.
          </li>
          <li>
            On the <AppLabelUI>Import timetable</AppLabelUI> screen, tap{" "}
            <AppLabelUI>Scan QR code</AppLabelUI> if your school shows a QR code
            next to your timetable, or{" "}
            <AppLabelUI>Paste an iCal link</AppLabelUI> to paste the calendar’s
            address (it often ends in <code>.ics</code>).
          </li>
        </StepsUI>
        <p>
          You can follow several calendars at once: add more or rename them from{" "}
          <AppLabelUI>Settings → Calendars</AppLabelUI>.
        </p>
      </SectionUI>
    </>
  )
}
