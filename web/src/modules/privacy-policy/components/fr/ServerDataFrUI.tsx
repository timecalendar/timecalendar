import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"

/** What the servers, diagnostics and camera handle. */
export function ServerDataFrUI() {
  return (
    <>
      <SectionUI id="donnees-serveur" title="Données traitées par nos serveurs">
        <SubHeadingUI>Calendriers synchronisés</SubHeadingUI>
        <p>
          Quand vous choisissez votre établissement et vos groupes, ou que vous
          importez un lien iCal (collé ou scanné depuis un QR code), ce lien est
          envoyé à nos serveurs. Ils le conservent avec un identifiant de
          calendrier (token) pour récupérer régulièrement l’emploi du temps,
          détecter les changements et vous les transmettre. Un lien iCal peut
          contenir un identifiant personnel attribué par votre établissement :
          nous ne l’utilisons que pour lire ce calendrier.
        </p>

        <SubHeadingUI>Notifications</SubHeadingUI>
        <p>
          Si vous autorisez les notifications, l’application envoie à nos
          serveurs le jeton de notification de votre appareil (token Firebase
          Cloud Messaging), vos réglages de notification et les identifiants de
          vos calendriers. Ce jeton n’est lié à aucune identité : il sert
          uniquement à vous prévenir quand un cours est ajouté, modifié ou
          annulé. Vous pouvez désactiver les notifications à tout moment dans
          l’application ou dans les réglages de votre appareil.
        </p>

        <SubHeadingUI>Formulaire de contact</SubHeadingUI>
        <p>
          Le formulaire de contact est facultatif. Si vous l’utilisez, nous
          recevons votre message, l’adresse e-mail que vous indiquez pour vous
          répondre, les identifiants de vos calendriers et une description
          technique de l’appareil (modèle, système d’exploitation, version de
          l’application). Quand vous signalez un import qui échoue, le lien du
          calendrier et le nom de l’établissement peuvent être joints pour nous
          aider à corriger le problème.
        </p>

        <SubHeadingUI>Rapport de migration vers la version 4</SubHeadingUI>
        <p>
          Lors du premier lancement de la version 4, l’application reprend les
          données de la version précédente présentes sur l’appareil, puis envoie
          une seule fois un rapport technique anonyme : nombre d’éléments repris
          ou ignorés par catégorie, durée, résultat, plateforme, versions de
          l’application et du système, et identifiants de calendriers. Ce
          rapport ne contient ni le contenu de vos événements, ni nom, ni
          adresse e-mail.
        </p>

        <SubHeadingUI>Journaux des serveurs</SubHeadingUI>
        <p>
          Comme tout service en ligne, nos serveurs enregistrent les requêtes
          reçues (adresse IP, date, adresse appelée) dans des journaux
          techniques conservés pour une durée limitée, à des fins de sécurité et
          de diagnostic.
        </p>
      </SectionUI>

      <SectionUI id="diagnostics" title="Diagnostics et statistiques d’usage">
        <ListUI>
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
        </ListUI>
        <p>
          Aucune de ces données n’est liée à votre identité, et aucune n’est
          utilisée pour vous suivre à des fins publicitaires.
        </p>
      </SectionUI>

      <SectionUI id="camera" title="Caméra">
        <p>
          L’application demande l’accès à la caméra uniquement pour scanner le
          QR code d’un calendrier. L’image n’est ni enregistrée ni envoyée :
          seul le lien contenu dans le QR code est utilisé. Aucune autre
          permission (position, contacts, photos, micro) n’est demandée.
        </p>
      </SectionUI>
    </>
  )
}
