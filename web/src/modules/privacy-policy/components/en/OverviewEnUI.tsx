import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"

/** Summary and the data kept on the device. */
export function OverviewEnUI() {
  return (
    <>
      <SectionUI id="summary" title="Summary">
        <p>
          TimeCalendar shows your school’s timetable and tells you when a class
          changes. The app is free. Its publisher is the data controller for the
          data described here and can be reached at <ContactEmailUI />.
        </p>
        <ListUI>
          <li>No account: the app never asks for your name or a password.</li>
          <li>No ads, no advertising tracking, no sale of data.</li>
          <li>
            Your personal events, checklists, hidden events and preferences stay
            on your device.
          </li>
          <li>
            Our servers only receive what they need to sync your calendars and
            send you notifications.
          </li>
        </ListUI>
        <p>
          This policy covers the TimeCalendar app (iPhone, iPad and Android) and
          the timecalendar.app website.
        </p>
      </SectionUI>

      <SectionUI id="on-device" title="Data stored on your device">
        <p>
          The following data is saved only in the app’s local storage. It is not
          sent to our servers and is deleted when you uninstall the app:
        </p>
        <ListUI>
          <li>the school and groups you picked, and your list of calendars;</li>
          <li>a copy of your timetable, so you can read it offline;</li>
          <li>
            your personal events, event checklists and the events you hid;
          </li>
          <li>
            your preferences: theme, language, time zone, notification settings;
          </li>
          <li>
            the email address you typed in the contact form, if you used it, so
            you don’t have to type it again.
          </li>
        </ListUI>
      </SectionUI>
    </>
  )
}
