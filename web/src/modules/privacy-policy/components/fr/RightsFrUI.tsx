import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"

/** Rights, security, cookies, children, changes and contact. */
export function RightsFrUI() {
  return (
    <>
      <SectionUI id="droits" title="Vos droits">
        <p>
          Conformément au RGPD, vous disposez d’un droit d’accès, de
          rectification, d’effacement, de limitation, d’opposition et de
          portabilité. Comme l’application n’a pas de compte, nous ne pouvons
          pas vous identifier sans votre aide : écrivez-nous à{" "}
          <ContactEmailUI /> en précisant l’adresse e-mail utilisée dans le
          formulaire de contact ou le calendrier concerné. Vous pouvez aussi
          désactiver les notifications, supprimer vos calendriers dans
          l’application ou la désinstaller.
        </p>
        <p>
          Vous pouvez introduire une réclamation auprès de la{" "}
          <ExternalLinkUI href="https://www.cnil.fr/fr/plaintes">
            CNIL
          </ExternalLinkUI>
          .
        </p>
      </SectionUI>

      <SectionUI id="securite" title="Sécurité">
        <p>
          Toutes les communications entre l’application et nos serveurs sont
          chiffrées (HTTPS). Aucune méthode de transmission ou de stockage
          n’étant sûre à 100 %, nous ne pouvons toutefois pas garantir une
          sécurité absolue.
        </p>
      </SectionUI>

      <SectionUI id="cookies" title="Cookies et liens externes">
        <p>
          L’application n’utilise pas de cookies. Elle peut ouvrir des sites
          tiers, comme le site de votre établissement : nous ne les exploitons
          pas et vous invitons à consulter leur propre politique de
          confidentialité.
        </p>
      </SectionUI>

      <SectionUI id="enfants" title="Enfants">
        <p>
          TimeCalendar s’adresse aux élèves et aux étudiants. Nous ne collectons
          pas sciemment de données personnelles identifiables d’enfants de moins
          de 15 ans. Si vous êtes parent ou tuteur et pensez que votre enfant
          nous en a transmis, contactez-nous pour que nous les supprimions.
        </p>
      </SectionUI>

      <SectionUI id="modifications" title="Modifications">
        <p>
          Nous pouvons mettre à jour cette politique, notamment quand
          l’application évolue. La date de dernière mise à jour figure en haut
          de cette page.
        </p>
      </SectionUI>

      <SectionUI id="contact" title="Contact">
        <p>
          Pour toute question sur cette politique ou sur vos données, ou pour
          obtenir de l’aide sur l’application : <ContactEmailUI />.
        </p>
      </SectionUI>
    </>
  )
}
