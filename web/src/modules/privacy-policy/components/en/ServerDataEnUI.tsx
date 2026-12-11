import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"

/** What the servers, diagnostics and camera handle. */
export function ServerDataEnUI() {
  return (
    <>
      <SectionUI id="server" title="Data processed by our servers">
        <SubHeadingUI>Synced calendars</SubHeadingUI>
        <p>
          When you pick your school and groups, or import an iCal link (pasted
          or scanned from a QR code), that link is sent to our servers. They
          keep it with a calendar identifier (token) to fetch your timetable
          regularly, detect changes and pass them on to you. An iCal link can
          contain a personal identifier issued by your school: we only use it to
          read that calendar.
        </p>

        <SubHeadingUI>Notifications</SubHeadingUI>
        <p>
          If you allow notifications, the app sends our servers your device’s
          notification token (a Firebase Cloud Messaging token), your
          notification settings and your calendar identifiers. The token is not
          linked to any identity: it is used only to tell you when a class is
          added, changed or cancelled. You can turn notifications off at any
          time in the app or in your device settings.
        </p>

        <SubHeadingUI>Contact form</SubHeadingUI>
        <p>
          The contact form is optional. If you use it, we receive your message,
          the email address you enter so we can reply, your calendar identifiers
          and a technical description of the device (model, operating system,
          app version). When you report an import that fails, the calendar link
          and the school name may be attached to help us fix it.
        </p>

        <SubHeadingUI>Version 4 migration report</SubHeadingUI>
        <p>
          The first time version 4 starts, the app carries over the data of the
          previous version found on the device, then sends a single anonymous
          technical report: how many items were carried over or skipped per
          category, duration, outcome, platform, app and system versions, and
          calendar identifiers. The report contains no event content, no name
          and no email address.
        </p>

        <SubHeadingUI>Server logs</SubHeadingUI>
        <p>
          Like any online service, our servers record the requests they receive
          (IP address, date, requested address) in technical logs kept for a
          limited time, for security and troubleshooting.
        </p>
      </SectionUI>

      <SectionUI id="diagnostics" title="Diagnostics and usage statistics">
        <ListUI>
          <li>
            <strong>Firebase Crashlytics</strong> receives a report when the app
            crashes or hits an error: device model, system and app versions, the
            error’s stack trace and technical context. These reports are used
            only to fix bugs.
          </li>
          <li>
            <strong>Firebase Analytics</strong> measures how screens and
            features are used to improve the app, using a random installation
            identifier, without an advertising identifier, without ad
            personalization and without tracking across apps or websites.
          </li>
        </ListUI>
        <p>
          None of this data is linked to your identity, and none of it is used
          to track you for advertising.
        </p>
      </SectionUI>

      <SectionUI id="camera" title="Camera">
        <p>
          The app asks for camera access only to scan a calendar’s QR code. The
          image is neither saved nor sent: only the link inside the QR code is
          used. The app asks for no other permission (location, contacts,
          photos, microphone).
        </p>
      </SectionUI>
    </>
  )
}
