import {
  ContactEmail,
  ExternalLink,
  List,
  PrivacyPolicyLayout,
  Section,
} from "./components"

export function PrivacyPolicyEn() {
  return (
    <PrivacyPolicyLayout lang="en">
      <Section id="summary" title="Summary">
        <p>
          TimeCalendar shows your school’s timetable and tells you when a class
          changes. The app is published by{" "}
          <ExternalLink href="https://www.samuelprak.fr/">
            Samuel Prak
          </ExternalLink>
          , the data controller for the data described here, and is free.
        </p>
        <List>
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
        </List>
        <p>
          This policy covers the TimeCalendar app (iPhone, iPad and Android) and
          the timecalendar.app website.
        </p>
      </Section>

      <Section id="on-device" title="Data stored on your device">
        <p>
          The following data is saved only in the app’s local storage. It is not
          sent to our servers and is deleted when you uninstall the app:
        </p>
        <List>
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
        </List>
      </Section>

      <Section id="server" title="Data processed by our servers">
        <h3 className="font-semibold text-gray-900">Synced calendars</h3>
        <p>
          When you pick your school and groups, or import an iCal link (pasted
          or scanned from a QR code), that link is sent to our servers. They
          keep it with a calendar identifier (token) to fetch your timetable
          regularly, detect changes and pass them on to you. An iCal link can
          contain a personal identifier issued by your school: we only use it to
          read that calendar.
        </p>

        <h3 className="font-semibold text-gray-900">Notifications</h3>
        <p>
          If you allow notifications, the app sends our servers your device’s
          notification token (a Firebase Cloud Messaging token), your
          notification settings and your calendar identifiers. The token is not
          linked to any identity: it is used only to tell you when a class is
          added, changed or cancelled. You can turn notifications off at any
          time in the app or in your device settings.
        </p>

        <h3 className="font-semibold text-gray-900">Contact form</h3>
        <p>
          The contact form is optional. If you use it, we receive your message,
          the email address you enter so we can reply, your calendar identifiers
          and a technical description of the device (model, operating system,
          app version). When you report an import that fails, the calendar link
          and the school name may be attached to help us fix it.
        </p>

        <h3 className="font-semibold text-gray-900">
          Version 4 migration report
        </h3>
        <p>
          The first time version 4 starts, the app carries over the data of the
          previous version found on the device, then sends a single anonymous
          technical report: how many items were carried over or skipped per
          category, duration, outcome, platform, app and system versions, and
          calendar identifiers. The report contains no event content, no name
          and no email address.
        </p>

        <h3 className="font-semibold text-gray-900">Server logs</h3>
        <p>
          Like any online service, our servers record the requests they receive
          (IP address, date, requested address) in technical logs kept for a
          limited time, for security and troubleshooting.
        </p>
      </Section>

      <Section id="diagnostics" title="Diagnostics and usage statistics">
        <List>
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
        </List>
        <p>
          None of this data is linked to your identity, and none of it is used
          to track you for advertising.
        </p>
      </Section>

      <Section id="camera" title="Camera">
        <p>
          The app asks for camera access only to scan a calendar’s QR code. The
          image is neither saved nor sent: only the link inside the QR code is
          used. The app asks for no other permission (location, contacts,
          photos, microphone).
        </p>
      </Section>

      <Section id="hosting" title="Hosting and service providers">
        <p>
          We do not sell or share your data. It is processed on our behalf by
          the following providers:
        </p>
        <List>
          <li>
            <strong>DigitalOcean</strong>: hosting of our servers and database
            in the European Union (Frankfurt data center, Germany).{" "}
            <ExternalLink href="https://www.digitalocean.com/legal/privacy-policy">
              Privacy policy
            </ExternalLink>
          </li>
          <li>
            <strong>Cloudflare (R2)</strong>: delivery of app updates.{" "}
            <ExternalLink href="https://www.cloudflare.com/privacypolicy/">
              Privacy policy
            </ExternalLink>
          </li>
          <li>
            <strong>Google Firebase</strong>: Cloud Messaging (notification
            delivery), Crashlytics (crash reports) and Analytics (usage
            statistics without advertising tracking).{" "}
            <ExternalLink href="https://firebase.google.com/support/privacy">
              Privacy and security in Firebase
            </ExternalLink>
          </li>
          <li>
            <strong>Apple Push Notification service</strong>: delivery of
            notifications on iPhone and iPad.{" "}
            <ExternalLink href="https://www.apple.com/legal/privacy/">
              Privacy policy
            </ExternalLink>
          </li>
        </List>
        <p>
          Google and Apple may process some data outside the European Union,
          including in the United States, under the safeguards the GDPR provides
          (standard contractual clauses or the Data Privacy Framework).
        </p>
      </Section>

      <Section id="legal-bases" title="Purposes and legal bases">
        <List>
          <li>
            Syncing your calendars and sending notifications: performing the
            service you ask for. Notifications are sent only with your
            permission.
          </li>
          <li>
            Answering your messages: your request, through the contact form.
          </li>
          <li>
            Diagnostics, usage statistics and the migration report: legitimate
            interest in running and improving the app.
          </li>
        </List>
      </Section>

      <Section id="retention" title="Retention">
        <List>
          <li>On-device data: until you delete it or uninstall the app.</li>
          <li>
            Calendar links and identifiers, notification tokens: as long as they
            are used to sync a calendar or send notifications.
          </li>
          <li>
            Messages sent through the contact form: as long as needed to handle
            your request.
          </li>
          <li>Crash reports: 90 days, as set by Firebase Crashlytics.</li>
        </List>
      </Section>

      <Section id="rights" title="Your rights">
        <p>
          Under the GDPR, you have the right to access, correct, erase, restrict
          and port your data, and to object to its processing. Because the app
          has no account, we cannot identify you without your help: write to{" "}
          <ContactEmail /> with the email address you used in the contact form
          or the calendar concerned. You can also turn notifications off, remove
          your calendars in the app or uninstall it.
        </p>
        <p>
          You can lodge a complaint with your data protection authority, in
          France the{" "}
          <ExternalLink href="https://www.cnil.fr/en/home">CNIL</ExternalLink>.
        </p>
      </Section>

      <Section id="security" title="Security">
        <p>
          All communication between the app and our servers is encrypted
          (HTTPS). No transmission or storage method is 100% secure, so we
          cannot guarantee absolute security.
        </p>
      </Section>

      <Section id="cookies" title="Cookies and external links">
        <p>
          The app uses no cookies. It can open third-party websites, such as
          your school’s: we do not operate them, so please read their own
          privacy policies.
        </p>
      </Section>

      <Section id="children" title="Children">
        <p>
          TimeCalendar is meant for pupils and students. We do not knowingly
          collect personally identifiable data from children under 15. If you
          are a parent or guardian and believe your child sent us some, contact
          us and we will delete it.
        </p>
      </Section>

      <Section id="changes" title="Changes">
        <p>
          We may update this policy, in particular when the app changes. The
          date of the last update is shown at the top of this page.
        </p>
      </Section>

      <Section id="contact" title="Contact">
        <p>
          For any question about this policy or your data, or for help with the
          app: <ContactEmail />.
        </p>
      </Section>
    </PrivacyPolicyLayout>
  )
}
