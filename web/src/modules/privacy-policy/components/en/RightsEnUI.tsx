import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"

/** Rights, security, cookies, children, changes and contact. */
export function RightsEnUI() {
  return (
    <>
      <SectionUI id="rights" title="Your rights">
        <p>
          Under the GDPR, you have the right to access, correct, erase, restrict
          and port your data, and to object to its processing. Because the app
          has no account, we cannot identify you without your help: write to{" "}
          <ContactEmailUI /> with the email address you used in the contact form
          or the calendar concerned. You can also turn notifications off, remove
          your calendars in the app or uninstall it.
        </p>
        <p>
          You can lodge a complaint with your data protection authority, in
          France the{" "}
          <ExternalLinkUI href="https://www.cnil.fr/en/home">
            CNIL
          </ExternalLinkUI>
          .
        </p>
      </SectionUI>

      <SectionUI id="security" title="Security">
        <p>
          All communication between the app and our servers is encrypted
          (HTTPS). No transmission or storage method is 100% secure, so we
          cannot guarantee absolute security.
        </p>
      </SectionUI>

      <SectionUI id="cookies" title="Cookies and external links">
        <p>
          The app uses no cookies. It can open third-party websites, such as
          your school’s: we do not operate them, so please read their own
          privacy policies.
        </p>
      </SectionUI>

      <SectionUI id="children" title="Children">
        <p>
          TimeCalendar is meant for pupils and students. We do not knowingly
          collect personally identifiable data from children under 15. If you
          are a parent or guardian and believe your child sent us some, contact
          us and we will delete it.
        </p>
      </SectionUI>

      <SectionUI id="changes" title="Changes">
        <p>
          We may update this policy, in particular when the app changes. The
          date of the last update is shown at the top of this page.
        </p>
      </SectionUI>

      <SectionUI id="contact" title="Contact">
        <p>
          For any question about this policy or your data, or for help with the
          app: <ContactEmailUI />.
        </p>
      </SectionUI>
    </>
  )
}
