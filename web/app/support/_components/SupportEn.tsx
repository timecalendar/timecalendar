import Link from "next/link"
import {
  ContactEmail,
  ExternalLink,
  List,
  PRIVACY_POLICY_PATHS,
  Section,
} from "modules/privacy-policy/components"
import {
  GITHUB_ISSUES_URL,
  STATUS_URL,
  Steps,
  SupportLayout,
  Ui,
} from "./SupportLayout"

const sections = [
  { id: "import", title: "Import your school timetable" },
  { id: "updates", title: "My timetable doesn’t update" },
  { id: "notifications", title: "I don’t get notifications" },
  { id: "qr-code", title: "QR code scanning doesn’t work" },
  { id: "version-4", title: "Upgrading from version 3 to version 4" },
  { id: "report", title: "Report a missing school or a bug" },
  { id: "contact", title: "Contact us" },
] as const

export function SupportEn() {
  return (
    <SupportLayout lang="en" sections={sections}>
      <Section id="import" title={sections[0].title}>
        <p>
          TimeCalendar needs no account and no password. On first launch, the
          app walks you to your timetable.
        </p>
        <h3 className="font-semibold text-gray-900">Your school is listed</h3>
        <Steps>
          <li>
            Swipe through the welcome pages (or tap <Ui>Skip</Ui>).
          </li>
          <li>Search for your school or university by name and pick it.</li>
          <li>
            Pick one or more groups (year, class, lab group…) and confirm. Your
            timetable appears in the Calendar tab.
          </li>
        </Steps>
        <h3 className="font-semibold text-gray-900">
          Your school isn’t listed
        </h3>
        <Steps>
          <li>
            In the school list, tap <Ui>I can’t find my school</Ui> and type its
            name.
          </li>
          <li>
            Follow the <Ui>Export guide</Ui>: choose the service your school
            uses (its student portal or timetable software) and follow the steps
            to get your calendar link.
          </li>
          <li>
            On the <Ui>Import timetable</Ui> screen, tap <Ui>Scan QR code</Ui>{" "}
            if your school shows a QR code next to your timetable, or{" "}
            <Ui>Paste an iCal link</Ui> to paste the calendar’s address (it
            often ends in <code>.ics</code>).
          </li>
        </Steps>
        <p>
          You can follow several calendars at once: add more or rename them from{" "}
          <Ui>Settings → Calendars</Ui>.
        </p>
      </Section>

      <Section id="updates" title={sections[1].title}>
        <p>
          Our servers re-read your school’s calendar regularly and the app keeps
          a copy so you can read it offline. If a change doesn’t show:
        </p>
        <List>
          <li>
            Pull the timetable down, or tap <Ui>Refresh</Ui>, to force an
            update. Check that the device is online.
          </li>
          <li>
            Check the <ExternalLink href={STATUS_URL}>status page</ExternalLink>
            : it shows whether the TimeCalendar service has a problem.
          </li>
          <li>
            Your school may have changed your calendar link (at the start of a
            term or when you change groups). Import it again, then delete the
            old one from <Ui>Settings → Calendars</Ui>.
          </li>
          <li>
            A class is missing but shows on the official timetable? Check that
            it isn’t hidden in <Ui>Settings → Hidden events</Ui>.
          </li>
        </List>
      </Section>

      <Section id="notifications" title={sections[2].title}>
        <p>
          TimeCalendar tells you when a class is added, moved or cancelled. The
          app works without notifications: <Ui>Settings → Activity</Ui> always
          lists recent changes.
        </p>
        <List>
          <li>
            Open <Ui>Settings → Notifications</Ui> and tap{" "}
            <Ui>Allow notifications</Ui>. If you denied them earlier, the screen
            offers to open the device settings to turn them back on.
          </li>
          <li>
            Check that <Ui>Subscribe to calendar-change notifications</Ui> is
            on.
          </li>
          <li>
            <Ui>Notification frequency</Ui> sets when they are sent: immediate
            changes are processed every five minutes, the daily summary at 19:00
            Paris time. Days ahead limits the changes you are told about to the
            period you choose.
          </li>
          <li>
            Focus modes, Do Not Disturb or your device’s battery saver can delay
            or hide notifications.
          </li>
        </List>
      </Section>

      <Section id="qr-code" title={sections[3].title}>
        <p>
          The camera is only used to read a calendar’s QR code: the image is
          neither saved nor sent. If camera access was denied, the scan screen
          offers to open the device settings to allow it. You can always paste
          the iCal link instead.
        </p>
      </Section>

      <Section id="version-4" title={sections[4].title}>
        <p>
          TimeCalendar 4 is a complete rewrite of the app. You update it from
          the App Store or Google Play as usual.
        </p>
        <List>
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
        </List>
      </Section>

      <Section id="report" title={sections[5].title}>
        <List>
          <li>
            <strong>In the app</strong>: open <Ui>Settings → Feedback</Ui> and
            describe the problem. The form attaches a technical description of
            the device to help us reproduce it.
          </li>
          <li>
            <strong>When an import fails</strong>: tap <Ui>Report a problem</Ui>{" "}
            under the error message. The calendar link and the school name are
            attached to your message.
          </li>
          <li>
            <strong>Missing school</strong>: send us its name and, if you can,
            the link to its timetable. We add it to the list for all its
            students.
          </li>
          <li>
            <strong>On GitHub</strong>: TimeCalendar’s code is public. You can
            open an issue on{" "}
            <ExternalLink href={GITHUB_ISSUES_URL}>
              github.com/timecalendar/timecalendar
            </ExternalLink>
            . Don’t post a personal calendar link in a public issue.
          </li>
        </List>
      </Section>

      <Section id="contact" title={sections[6].title}>
        <p>
          Write to us at <ContactEmail />, in English or French. We usually
          reply within a few days. Tell us your school, the app version (
          <Ui>Settings → About</Ui>) and your device model.
        </p>
        <p>
          To learn which data the app processes, read our{" "}
          <Link
            href={PRIVACY_POLICY_PATHS.en}
            className="text-blue-600 hover:text-blue-800 underline"
          >
            privacy policy
          </Link>
          .
        </p>
      </Section>
    </SupportLayout>
  )
}
