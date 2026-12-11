import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { STATUS_URL, SUPPORT_SECTIONS } from "@/modules/support/constants"

const sections = SUPPORT_SECTIONS.en

/** Updates, notifications and QR code scanning. */
export function TroubleshootingEnUI() {
  return (
    <>
      <SectionUI id="updates" title={sections[1].title}>
        <p>
          Our servers re-read your school’s calendar regularly and the app keeps
          a copy so you can read it offline. If a change doesn’t show:
        </p>
        <ListUI>
          <li>
            Pull the timetable down, or tap <AppLabelUI>Refresh</AppLabelUI>, to
            force an update. Check that the device is online.
          </li>
          <li>
            Check the{" "}
            <ExternalLinkUI href={STATUS_URL}>status page</ExternalLinkUI>: it
            shows whether the TimeCalendar service has a problem.
          </li>
          <li>
            Your school may have changed your calendar link (at the start of a
            term or when you change groups). Import it again, then delete the
            old one from <AppLabelUI>Settings → Calendars</AppLabelUI>.
          </li>
          <li>
            A class is missing but shows on the official timetable? Check that
            it isn’t hidden in <AppLabelUI>Settings → Hidden events</AppLabelUI>
            .
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="notifications" title={sections[2].title}>
        <p>
          TimeCalendar tells you when a class is added, moved or cancelled. The
          app works without notifications:{" "}
          <AppLabelUI>Settings → Activity</AppLabelUI> always lists recent
          changes.
        </p>
        <ListUI>
          <li>
            Open <AppLabelUI>Settings → Notifications</AppLabelUI> and tap{" "}
            <AppLabelUI>Allow notifications</AppLabelUI>. If you denied them
            earlier, the screen offers to open the device settings to turn them
            back on.
          </li>
          <li>
            Check that{" "}
            <AppLabelUI>Subscribe to calendar-change notifications</AppLabelUI>{" "}
            is on.
          </li>
          <li>
            <AppLabelUI>Notification frequency</AppLabelUI> sets when they are
            sent: immediate changes are processed every five minutes, the daily
            summary at 19:00 Paris time. Days ahead limits the changes you are
            told about to the period you choose.
          </li>
          <li>
            Focus modes, Do Not Disturb or your device’s battery saver can delay
            or hide notifications.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="qr-code" title={sections[3].title}>
        <p>
          The camera is only used to read a calendar’s QR code: the image is
          neither saved nor sent. If camera access was denied, the scan screen
          offers to open the device settings to allow it. You can always paste
          the iCal link instead.
        </p>
      </SectionUI>
    </>
  )
}
