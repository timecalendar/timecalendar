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
  {
    id: "importer",
    title: "Importer l’emploi du temps de votre établissement",
  },
  { id: "mise-a-jour", title: "Mon emploi du temps ne se met pas à jour" },
  { id: "notifications", title: "Je ne reçois pas de notifications" },
  { id: "qr-code", title: "Le scan du QR code ne fonctionne pas" },
  { id: "version-4", title: "Passer de la version 3 à la version 4" },
  {
    id: "signaler",
    title: "Signaler un établissement manquant ou un bug",
  },
  { id: "contact", title: "Nous contacter" },
] as const

export function SupportFr() {
  return (
    <SupportLayout lang="fr" sections={sections}>
      <Section id="importer" title={sections[0].title}>
        <p>
          TimeCalendar ne demande ni compte ni mot de passe. Au premier
          lancement, l’application vous guide jusqu’à votre emploi du temps.
        </p>
        <h3 className="font-semibold text-gray-900">
          Votre établissement est dans la liste
        </h3>
        <Steps>
          <li>
            Faites défiler les pages de bienvenue (ou touchez <Ui>Passer</Ui>).
          </li>
          <li>
            Cherchez votre école ou votre université par son nom, puis
            choisissez-la.
          </li>
          <li>
            Choisissez un ou plusieurs groupes (promotion, TD, TP…) et validez.
            Votre emploi du temps s’affiche dans l’onglet Calendrier.
          </li>
        </Steps>
        <h3 className="font-semibold text-gray-900">
          Votre établissement n’est pas dans la liste
        </h3>
        <Steps>
          <li>
            Dans la liste des établissements, touchez{" "}
            <Ui>Je ne trouve pas mon établissement</Ui> et saisissez son nom.
          </li>
          <li>
            Suivez le <Ui>Guide d’exportation</Ui> : choisissez le service
            utilisé par votre établissement (son ENT ou son logiciel d’emploi du
            temps) et suivez les étapes pour obtenir le lien de votre
            calendrier.
          </li>
          <li>
            Sur l’écran <Ui>Importer l’emploi du temps</Ui>, touchez{" "}
            <Ui>Scanner un QR code</Ui> si votre établissement affiche un QR
            code à côté de votre emploi du temps, ou{" "}
            <Ui>Coller un lien iCal</Ui> pour coller l’adresse du calendrier
            (elle se termine souvent par <code>.ics</code>).
          </li>
        </Steps>
        <p>
          Vous pouvez suivre plusieurs calendriers à la fois : ajoutez-en
          d’autres ou renommez-les depuis <Ui>Réglages → Calendriers</Ui>.
        </p>
      </Section>

      <Section id="mise-a-jour" title={sections[1].title}>
        <p>
          Nos serveurs relisent régulièrement le calendrier de votre
          établissement et l’application garde une copie pour l’affichage hors
          ligne. Si un changement n’apparaît pas :
        </p>
        <List>
          <li>
            Tirez l’emploi du temps vers le bas, ou touchez <Ui>Actualiser</Ui>,
            pour forcer une mise à jour. Vérifiez que l’appareil est connecté à
            Internet.
          </li>
          <li>
            Consultez la{" "}
            <ExternalLink href={STATUS_URL}>page de statut</ExternalLink> : elle
            indique si le service TimeCalendar rencontre un problème.
          </li>
          <li>
            Votre établissement a pu changer le lien de votre calendrier (à la
            rentrée ou en changeant de groupe). Importez-le de nouveau, puis
            supprimez l’ancien depuis <Ui>Réglages → Calendriers</Ui>.
          </li>
          <li>
            Un cours manque alors qu’il apparaît sur l’emploi du temps officiel
            ? Vérifiez qu’il n’est pas masqué dans{" "}
            <Ui>Réglages → Événements masqués</Ui>.
          </li>
        </List>
      </Section>

      <Section id="notifications" title={sections[2].title}>
        <p>
          TimeCalendar vous prévient quand un cours est ajouté, déplacé ou
          annulé. L’application fonctionne sans notifications :{" "}
          <Ui>Réglages → Activité</Ui> liste toujours les changements récents.
        </p>
        <List>
          <li>
            Ouvrez <Ui>Réglages → Notifications</Ui> et touchez{" "}
            <Ui>Autoriser les notifications</Ui>. Si vous les avez refusées,
            l’écran propose d’ouvrir les réglages de l’appareil pour les
            réactiver.
          </li>
          <li>
            Vérifiez que l’option{" "}
            <Ui>S’abonner aux notifications de modifications du calendrier</Ui>{" "}
            est activée.
          </li>
          <li>
            La <Ui>Fréquence des notifications</Ui> règle le moment de l’envoi :
            les changements immédiats sont traités toutes les cinq minutes, le
            résumé quotidien à 19 h (heure de Paris). Le nombre de jours à
            l’avance limite les changements signalés à la période choisie.
          </li>
          <li>
            Les modes Concentration, Ne pas déranger ou l’économiseur de
            batterie de votre appareil peuvent retarder ou masquer les
            notifications.
          </li>
        </List>
      </Section>

      <Section id="qr-code" title={sections[3].title}>
        <p>
          La caméra sert uniquement à lire le QR code d’un calendrier : l’image
          n’est ni enregistrée ni envoyée. Si l’accès à la caméra a été refusé,
          l’écran de scan propose d’ouvrir les réglages de l’appareil pour
          l’autoriser. Vous pouvez aussi toujours coller le lien iCal à la
          place.
        </p>
      </Section>

      <Section id="version-4" title={sections[4].title}>
        <p>
          TimeCalendar 4 est une réécriture complète de l’application. La mise à
          jour se fait depuis l’App Store ou Google Play, comme d’habitude.
        </p>
        <List>
          <li>
            Au premier lancement après la mise à jour, vos calendriers, vos
            événements personnels et vos réglages de la version 3 sont repris
            automatiquement. Vous n’avez rien à réimporter.
          </li>
          <li>
            Laissez l’application ouverte quelques secondes lors de ce premier
            lancement, avec une connexion Internet, pour qu’elle récupère votre
            emploi du temps.
          </li>
          <li>
            Il manque un calendrier ou un événement après la mise à jour ?
            Écrivez-nous en précisant le modèle de votre appareil : nous pouvons
            vous aider à le retrouver.
          </li>
        </List>
      </Section>

      <Section id="signaler" title={sections[5].title}>
        <List>
          <li>
            <strong>Depuis l’application</strong> : ouvrez{" "}
            <Ui>Réglages → Retours et suggestions</Ui> et décrivez le problème.
            Le formulaire joint une description technique de l’appareil pour
            nous aider à le reproduire.
          </li>
          <li>
            <strong>Quand un import échoue</strong> : touchez{" "}
            <Ui>Signaler un problème</Ui> sous le message d’erreur. Le lien du
            calendrier et le nom de l’établissement sont joints à votre message.
          </li>
          <li>
            <strong>Établissement manquant</strong> : envoyez-nous son nom et,
            si possible, le lien de son emploi du temps. Nous l’ajoutons à la
            liste pour tous ses étudiants.
          </li>
          <li>
            <strong>Sur GitHub</strong> : le code de TimeCalendar est public.
            Vous pouvez ouvrir un ticket sur{" "}
            <ExternalLink href={GITHUB_ISSUES_URL}>
              github.com/timecalendar/timecalendar
            </ExternalLink>
            . Ne publiez pas de lien de calendrier personnel dans un ticket
            public.
          </li>
        </List>
      </Section>

      <Section id="contact" title={sections[6].title}>
        <p>
          Écrivez-nous à <ContactEmail />, en français ou en anglais. Nous
          répondons en général sous quelques jours. Indiquez votre
          établissement, la version de l’application (
          <Ui>Réglages → À propos</Ui>) et le modèle de votre appareil.
        </p>
        <p>
          Pour savoir quelles données l’application traite, consultez notre{" "}
          <Link
            href={PRIVACY_POLICY_PATHS.fr}
            className="text-blue-600 hover:text-blue-800 underline"
          >
            politique de confidentialité
          </Link>
          .
        </p>
      </Section>
    </SupportLayout>
  )
}
