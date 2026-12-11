import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { TextLink } from "@/modules/shared/components/TextLink"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { PRIVACY_POLICY_PATHS } from "@/modules/privacy-policy/constants"
import {
  GITHUB_ISSUES_URL,
  SUPPORT_SECTIONS,
} from "@/modules/support/constants"

const sections = SUPPORT_SECTIONS.en

/** Version 4 upgrade, reporting a problem and contact. */
export function FeedbackEnUI() {
  return (
    <>
      <SectionUI id="version-4" title={sections[4].title}>
        <p>
          TimeCalendar 4 is a complete rewrite of the app. You update it from
          the App Store or Google Play as usual.
        </p>
        <ListUI>
          <li>
            On the first launch after the update, your calendars, personal
            events and settings from version 3 carry over automatically. There
            is nothing to import again.
          </li>
          <li>
            Keep the app open for a few seconds on that first launch, with an
            internet connection, so it can fetch your timetable.
          </li>
          <li>
            A calendar or an event is missing after the update? Write to us with
            your device model: we can help you get it back.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="report" title={sections[5].title}>
        <ListUI>
          <li>
            <strong>In the app</strong>: open{" "}
            <AppLabelUI>Settings → Feedback</AppLabelUI> and describe the
            problem. The form attaches a technical description of the device to
            help us reproduce it.
          </li>
          <li>
            <strong>When an import fails</strong>: tap{" "}
            <AppLabelUI>Report a problem</AppLabelUI> under the error message.
            The calendar link and the school name are attached to your message.
          </li>
          <li>
            <strong>Missing school</strong>: send us its name and, if you can,
            the link to its timetable. We add it to the list for all its
            students.
          </li>
          <li>
            <strong>On GitHub</strong>: TimeCalendar’s code is public. You can
            open an issue on{" "}
            <ExternalLinkUI href={GITHUB_ISSUES_URL}>
              github.com/timecalendar/timecalendar
            </ExternalLinkUI>
            . Don’t post a personal calendar link in a public issue.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="contact" title={sections[6].title}>
        <p>
          Write to us at <ContactEmailUI />, in English or French. We usually
          reply within a few days. Tell us your school, the app version (
          <AppLabelUI>Settings → About</AppLabelUI>) and your device model.
        </p>
        <p>
          To learn which data the app processes, read our{" "}
          <TextLink to={PRIVACY_POLICY_PATHS.en}>privacy policy</TextLink>.
        </p>
      </SectionUI>
    </>
  )
}
