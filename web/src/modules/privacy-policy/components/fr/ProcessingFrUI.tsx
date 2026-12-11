import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"

/** Providers, legal bases and retention. */
export function ProcessingFrUI() {
  return (
    <>
      <SectionUI id="hebergement" title="Hébergement et sous-traitants">
        <p>
          Nous ne vendons ni ne partageons vos données. Elles sont traitées pour
          notre compte par les prestataires suivants :
        </p>
        <ListUI>
          <li>
            <strong>DigitalOcean</strong> : hébergement de nos serveurs et de
            notre base de données dans l’Union européenne (centre de données de
            Francfort, Allemagne).{" "}
            <ExternalLinkUI href="https://www.digitalocean.com/legal/privacy-policy">
              Politique de confidentialité
            </ExternalLinkUI>
          </li>
          <li>
            <strong>Cloudflare (R2)</strong> : distribution des mises à jour de
            l’application.{" "}
            <ExternalLinkUI href="https://www.cloudflare.com/privacypolicy/">
              Politique de confidentialité
            </ExternalLinkUI>
          </li>
          <li>
            <strong>Google Firebase</strong> : Cloud Messaging (envoi des
            notifications), Crashlytics (rapports de plantage) et Analytics
            (statistiques d’usage sans suivi publicitaire).{" "}
            <ExternalLinkUI href="https://firebase.google.com/support/privacy">
              Confidentialité et sécurité dans Firebase
            </ExternalLinkUI>
          </li>
          <li>
            <strong>Apple Push Notification service</strong> : acheminement des
            notifications sur iPhone et iPad.{" "}
            <ExternalLinkUI href="https://www.apple.com/fr/legal/privacy/">
              Politique de confidentialité
            </ExternalLinkUI>
          </li>
        </ListUI>
        <p>
          Google et Apple peuvent traiter certaines données hors de l’Union
          européenne, notamment aux États-Unis, dans le cadre des garanties
          prévues par le RGPD (clauses contractuelles types ou Data Privacy
          Framework).
        </p>
      </SectionUI>

      <SectionUI id="bases-legales" title="Finalités et bases légales">
        <ListUI>
          <li>
            Synchroniser vos calendriers et vous envoyer des notifications :
            exécution du service que vous demandez. Les notifications ne sont
            envoyées qu’avec votre autorisation.
          </li>
          <li>
            Répondre à vos messages : votre demande, via le formulaire de
            contact.
          </li>
          <li>
            Diagnostics, statistiques d’usage et rapport de migration : intérêt
            légitime à faire fonctionner et améliorer l’application.
          </li>
        </ListUI>
      </SectionUI>

      <SectionUI id="conservation" title="Durées de conservation">
        <ListUI>
          <li>
            Données locales : jusqu’à ce que vous les supprimiez ou
            désinstalliez l’application.
          </li>
          <li>
            Liens et identifiants de calendrier, jetons de notification : tant
            qu’ils sont utilisés pour synchroniser un calendrier ou envoyer des
            notifications.
          </li>
          <li>
            Messages envoyés par le formulaire de contact : le temps nécessaire
            pour traiter votre demande.
          </li>
          <li>
            Rapports de plantage : 90 jours, durée fixée par Firebase
            Crashlytics.
          </li>
        </ListUI>
      </SectionUI>
    </>
  )
}
