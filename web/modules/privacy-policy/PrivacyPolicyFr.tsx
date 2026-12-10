import {
  ContactEmail,
  ExternalLink,
  List,
  PrivacyPolicyLayout,
  Section,
} from "./components"

export function PrivacyPolicyFr() {
  return (
    <PrivacyPolicyLayout lang="fr">
      <Section id="resume" title="En bref">
        <p>
          TimeCalendar affiche l’emploi du temps de votre établissement et vous
          prévient quand un cours change. L’application est éditée par{" "}
          <ExternalLink href="https://www.samuelprak.fr/">
            Samuel Prak
          </ExternalLink>
          , responsable du traitement des données décrites ici, et fournie
          gratuitement.
        </p>
        <List>
          <li>
            Aucun compte : l’application ne vous demande ni nom, ni prénom, ni
            mot de passe.
          </li>
          <li>
            Aucune publicité, aucun suivi publicitaire, aucune revente de
            données.
          </li>
          <li>
            Vos événements personnels, checklists, événements masqués et
            préférences restent sur votre appareil.
          </li>
          <li>
            Nos serveurs ne reçoivent que ce qui est nécessaire pour
            synchroniser vos calendriers et vous envoyer des notifications.
          </li>
        </List>
        <p>
          Cette politique s’applique à l’application TimeCalendar (iPhone, iPad
          et Android) et au site timecalendar.app.
        </p>
      </Section>

      <Section
        id="donnees-appareil"
        title="Données stockées sur votre appareil"
      >
        <p>
          Les données suivantes sont enregistrées uniquement dans le stockage
          local de l’application. Elles ne sont pas envoyées à nos serveurs et
          sont supprimées quand vous désinstallez l’application :
        </p>
        <List>
          <li>
            l’établissement et les groupes que vous avez choisis, et la liste de
            vos calendriers ;
          </li>
          <li>
            une copie de votre emploi du temps, pour le consulter hors ligne ;
          </li>
          <li>
            vos événements personnels, vos checklists d’événements et les
            événements que vous avez masqués ;
          </li>
          <li>
            vos préférences : thème, langue, fuseau horaire, réglages des
            notifications ;
          </li>
          <li>
            l’adresse e-mail saisie dans le formulaire de contact, si vous
            l’avez utilisé, pour ne pas avoir à la retaper.
          </li>
        </List>
      </Section>

      <Section id="donnees-serveur" title="Données traitées par nos serveurs">
        <h3 className="font-semibold text-gray-900">
          Calendriers synchronisés
        </h3>
        <p>
          Quand vous choisissez votre établissement et vos groupes, ou que vous
          importez un lien iCal (collé ou scanné depuis un QR code), ce lien est
          envoyé à nos serveurs. Ils le conservent avec un identifiant de
          calendrier (token) pour récupérer régulièrement l’emploi du temps,
          détecter les changements et vous les transmettre. Un lien iCal peut
          contenir un identifiant personnel attribué par votre établissement :
          nous ne l’utilisons que pour lire ce calendrier.
        </p>

        <h3 className="font-semibold text-gray-900">Notifications</h3>
        <p>
          Si vous autorisez les notifications, l’application envoie à nos
          serveurs le jeton de notification de votre appareil (token Firebase
          Cloud Messaging), vos réglages de notification et les identifiants de
          vos calendriers. Ce jeton n’est lié à aucune identité : il sert
          uniquement à vous prévenir quand un cours est ajouté, modifié ou
          annulé. Vous pouvez désactiver les notifications à tout moment dans
          l’application ou dans les réglages de votre appareil.
        </p>

        <h3 className="font-semibold text-gray-900">Formulaire de contact</h3>
        <p>
          Le formulaire de contact est facultatif. Si vous l’utilisez, nous
          recevons votre message, l’adresse e-mail que vous indiquez pour vous
          répondre, les identifiants de vos calendriers et une description
          technique de l’appareil (modèle, système d’exploitation, version de
          l’application). Quand vous signalez un import qui échoue, le lien du
          calendrier et le nom de l’établissement peuvent être joints pour nous
          aider à corriger le problème.
        </p>

        <h3 className="font-semibold text-gray-900">
          Rapport de migration vers la version 4
        </h3>
        <p>
          Lors du premier lancement de la version 4, l’application reprend les
          données de la version précédente présentes sur l’appareil, puis envoie
          une seule fois un rapport technique anonyme : nombre d’éléments repris
          ou ignorés par catégorie, durée, résultat, plateforme, versions de
          l’application et du système, et identifiants de calendriers. Ce
          rapport ne contient ni le contenu de vos événements, ni nom, ni
          adresse e-mail.
        </p>

        <h3 className="font-semibold text-gray-900">Journaux des serveurs</h3>
        <p>
          Comme tout service en ligne, nos serveurs enregistrent les requêtes
          reçues (adresse IP, date, adresse appelée) dans des journaux
          techniques conservés pour une durée limitée, à des fins de sécurité et
          de diagnostic.
        </p>
      </Section>

      <Section id="diagnostics" title="Diagnostics et statistiques d’usage">
        <List>
          <li>
            <strong>Firebase Crashlytics</strong> reçoit un rapport quand
            l’application plante ou rencontre une erreur : modèle de l’appareil,
            version du système et de l’application, trace de l’erreur et
            contexte technique. Ces rapports servent uniquement à corriger les
            bugs.
          </li>
          <li>
            <strong>Firebase Analytics</strong> mesure l’utilisation des écrans
            et des fonctionnalités pour améliorer l’application, à l’aide d’un
            identifiant d’installation aléatoire, sans identifiant publicitaire,
            sans personnalisation publicitaire et sans suivi entre applications
            ou sites.
          </li>
        </List>
        <p>
          Aucune de ces données n’est liée à votre identité, et aucune n’est
          utilisée pour vous suivre à des fins publicitaires.
        </p>
      </Section>

      <Section id="camera" title="Caméra">
        <p>
          L’application demande l’accès à la caméra uniquement pour scanner le
          QR code d’un calendrier. L’image n’est ni enregistrée ni envoyée :
          seul le lien contenu dans le QR code est utilisé. Aucune autre
          permission (position, contacts, photos, micro) n’est demandée.
        </p>
      </Section>

      <Section id="hebergement" title="Hébergement et sous-traitants">
        <p>
          Nous ne vendons ni ne partageons vos données. Elles sont traitées pour
          notre compte par les prestataires suivants :
        </p>
        <List>
          <li>
            <strong>DigitalOcean</strong> : hébergement de nos serveurs et de
            notre base de données dans l’Union européenne (centre de données de
            Francfort, Allemagne).{" "}
            <ExternalLink href="https://www.digitalocean.com/legal/privacy-policy">
              Politique de confidentialité
            </ExternalLink>
          </li>
          <li>
            <strong>Cloudflare (R2)</strong> : distribution des mises à jour de
            l’application.{" "}
            <ExternalLink href="https://www.cloudflare.com/privacypolicy/">
              Politique de confidentialité
            </ExternalLink>
          </li>
          <li>
            <strong>Google Firebase</strong> : Cloud Messaging (envoi des
            notifications), Crashlytics (rapports de plantage) et Analytics
            (statistiques d’usage sans suivi publicitaire).{" "}
            <ExternalLink href="https://firebase.google.com/support/privacy">
              Confidentialité et sécurité dans Firebase
            </ExternalLink>
          </li>
          <li>
            <strong>Apple Push Notification service</strong> : acheminement des
            notifications sur iPhone et iPad.{" "}
            <ExternalLink href="https://www.apple.com/fr/legal/privacy/">
              Politique de confidentialité
            </ExternalLink>
          </li>
        </List>
        <p>
          Google et Apple peuvent traiter certaines données hors de l’Union
          européenne, notamment aux États-Unis, dans le cadre des garanties
          prévues par le RGPD (clauses contractuelles types ou Data Privacy
          Framework).
        </p>
      </Section>

      <Section id="bases-legales" title="Finalités et bases légales">
        <List>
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
        </List>
      </Section>

      <Section id="conservation" title="Durées de conservation">
        <List>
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
        </List>
      </Section>

      <Section id="droits" title="Vos droits">
        <p>
          Conformément au RGPD, vous disposez d’un droit d’accès, de
          rectification, d’effacement, de limitation, d’opposition et de
          portabilité. Comme l’application n’a pas de compte, nous ne pouvons
          pas vous identifier sans votre aide : écrivez-nous à <ContactEmail />{" "}
          en précisant l’adresse e-mail utilisée dans le formulaire de contact
          ou le calendrier concerné. Vous pouvez aussi désactiver les
          notifications, supprimer vos calendriers dans l’application ou la
          désinstaller.
        </p>
        <p>
          Vous pouvez introduire une réclamation auprès de la{" "}
          <ExternalLink href="https://www.cnil.fr/fr/plaintes">
            CNIL
          </ExternalLink>
          .
        </p>
      </Section>

      <Section id="securite" title="Sécurité">
        <p>
          Toutes les communications entre l’application et nos serveurs sont
          chiffrées (HTTPS). Aucune méthode de transmission ou de stockage
          n’étant sûre à 100 %, nous ne pouvons toutefois pas garantir une
          sécurité absolue.
        </p>
      </Section>

      <Section id="cookies" title="Cookies et liens externes">
        <p>
          L’application n’utilise pas de cookies. Elle peut ouvrir des sites
          tiers, comme le site de votre établissement : nous ne les exploitons
          pas et vous invitons à consulter leur propre politique de
          confidentialité.
        </p>
      </Section>

      <Section id="enfants" title="Enfants">
        <p>
          TimeCalendar s’adresse aux élèves et aux étudiants. Nous ne collectons
          pas sciemment de données personnelles identifiables d’enfants de moins
          de 15 ans. Si vous êtes parent ou tuteur et pensez que votre enfant
          nous en a transmis, contactez-nous pour que nous les supprimions.
        </p>
      </Section>

      <Section id="modifications" title="Modifications">
        <p>
          Nous pouvons mettre à jour cette politique, notamment quand
          l’application évolue. La date de dernière mise à jour figure en haut
          de cette page.
        </p>
      </Section>

      <Section id="contact" title="Contact">
        <p>
          Pour toute question sur cette politique ou sur vos données, ou pour
          obtenir de l’aide sur l’application : <ContactEmail />.
        </p>
      </Section>
    </PrivacyPolicyLayout>
  )
}
