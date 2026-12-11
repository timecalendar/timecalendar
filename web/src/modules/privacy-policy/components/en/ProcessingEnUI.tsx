import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"

/** Providers, legal bases and retention. */
export function ProcessingEnUI() {
  return (
    <>
      <SectionUI id="hosting" title="Hosting and service providers">
        <p>
          We do not sell or share your data. It is processed on our behalf by
          the following providers:
        </p>
        <ListUI>
          <li>
            <strong>DigitalOcean</strong>: hosting of our servers and database
            in the European Union (Frankfurt data center, Germany).{" "}
            <ExternalLinkUI href="https://www.digitalocean.com/legal/privacy-policy">
              Privacy policy
            </ExternalLinkUI>
          </li>
          <li>
            <strong>Cloudflare (R2)</strong>: delivery of app updates.{" "}
            <ExternalLinkUI href="https://www.cloudflare.com/privacypolicy/">
              Privacy policy
            </ExternalLinkUI>
          </li>
          <li>
            <strong>Google Firebase</strong>: Cloud Messaging (notification
            delivery), Crashlytics (crash reports) and Analytics (usage
            statistics without advertising tracking).{" "}
            <ExternalLinkUI href="https://firebase.google.com/support/privacy">
              Privacy and security in Firebase
            </ExternalLinkUI>
          </li>
          <li>
            <strong>Apple Push Notification service</strong>: delivery of
            notifications on iPhone and iPad.{" "}
            <ExternalLinkUI href="https://www.apple.com/legal/privacy/">
              Privacy policy
            </ExternalLinkUI>
          </li>
        </ListUI>
        <p>
          Google and Apple may process some data outside the European Union,
          including in the United States, under the safeguards the GDPR provides
          (standard contractual clauses or the Data Privacy Framework).
        </p>
      </SectionUI>

      <SectionUI id="legal-bases" title="Purposes and legal bases">
        <ListUI>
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
        </ListUI>
      </SectionUI>

      <SectionUI id="retention" title="Retention">
        <ListUI>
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
        </ListUI>
      </SectionUI>
    </>
  )
}
