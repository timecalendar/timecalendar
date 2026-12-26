import { S3_PUBLIC_BUCKET_CLIENT_URL } from "config/constants"
import {
  EXPORT_GUIDE_PROVIDER_KIND,
  EXPORT_GUIDE_SCHEMA_VERSION,
  EXPORT_GUIDE_VARIANT_SLUGS,
  ExportGuideCatalogueV1,
  ExportGuideLocale,
  ExportGuidePageV1,
  ExportGuideProviderV1,
  ExportGuideVariantSlug,
  INITIAL_EXPORT_GUIDE_PROVIDER_SLUGS,
} from "modules/export-guide/models/export-guide.model"
import { ExportGuideValidationError } from "modules/export-guide/validation/export-guide-validation.error"

/**
 * Phones download the pictures from the public storage, in the folder of this
 * version, and keep them by address. So a changed picture takes a new file name,
 * and must be in the public storage before a server that names it starts. The
 * version itself can stay: phones ask for its content again each time.
 */
export const INITIAL_EXPORT_GUIDE_VERSION = "2026-09-07.1"

export const resolveInitialExportGuideAssetOrigin = (value: string): string => {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ExportGuideValidationError("asset_origin")
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new ExportGuideValidationError("asset_origin")
  return url.origin
}

export const INITIAL_EXPORT_GUIDE_ASSET_ORIGIN =
  resolveInitialExportGuideAssetOrigin(S3_PUBLIC_BUCKET_CLIENT_URL)

const image = (
  path: string,
  byteSize: number,
  width: number,
  height: number,
  altText: string,
  caption: string,
) => ({
  url: `${INITIAL_EXPORT_GUIDE_ASSET_ORIGIN}/export-guides/${INITIAL_EXPORT_GUIDE_VERSION}/${path}`,
  mimeType: "image/png" as const,
  byteSize,
  width,
  height,
  altText,
  caption,
})

type ProviderSlug = (typeof INITIAL_EXPORT_GUIDE_PROVIDER_SLUGS)[number]

const frPages: Record<ProviderSlug, readonly ExportGuidePageV1[]> = {
  ade: [
    {
      title: "Sélectionnez vos groupes",
      description:
        "Dans la partie gauche d'ADE, sélectionnez tous les groupes et cours auxquels vous appartenez.",
      image: image(
        "fr/ade/groupes.png",
        54779,
        1500,
        934,
        "Liste des groupes dans ADE",
        "Sélectionnez tous vos groupes dans la partie gauche.",
      ),
    },
    {
      title: "Ouvrez l'exportation",
      description:
        "Cliquez sur l'icône d'exportation du calendrier en bas à gauche.",
      image: image(
        "fr/ade/export.png",
        11098,
        582,
        224,
        "Icône d'exportation d'ADE",
        "Cliquez sur l'icône du calendrier.",
      ),
    },
    {
      title: "Configurez la période",
      description:
        "Choisissez les dates de début et de fin de votre année universitaire, puis générez l'URL.",
      image: image(
        "fr/ade/periode.png",
        54079,
        582,
        351,
        "Fenêtre de configuration de la période ADE",
        "Sélectionnez les dates de début et de fin.",
      ),
    },
    {
      title: "Copiez l'URL",
      description:
        "Copiez l'adresse du lien iCal généré afin de l'ajouter dans TimeCalendar.",
      image: image(
        "fr/ade/url-2.png",
        19173,
        714,
        349,
        "URL iCal générée par ADE",
        "Copiez l'adresse du lien affiché.",
      ),
    },
  ],
  hplanning: [
    {
      title: "Ouvrez l'exportation",
      description:
        "Dans la rubrique Cours, ouvrez votre emploi du temps puis cliquez sur l'icône Agenda en haut à droite.",
      image: image(
        "fr/hplanning/export.png",
        28429,
        340,
        231,
        "Icône Agenda dans Hyperplanning",
        "Cliquez sur l'icône Agenda.",
      ),
    },
    {
      title: "Copiez l'URL",
      description:
        "Conservez Toutes les semaines publiées, puis copiez l'URL affichée dans la zone de texte.",
      image: image(
        "fr/hplanning/url-2.png",
        33672,
        440,
        481,
        "Fenêtre d'exportation Hyperplanning",
        "Choisissez toutes les semaines publiées et copiez l'URL.",
      ),
    },
  ],
  celcat: [
    {
      title: "Sélectionnez votre groupe",
      description:
        "En haut à gauche, choisissez votre groupe dans le menu déroulant.",
      image: image(
        "fr/celcat/groupes.png",
        23142,
        940,
        478,
        "Menu de sélection des groupes Celcat",
        "Sélectionnez votre groupe.",
      ),
    },
    {
      title: "Sélectionnez toutes les semaines",
      description: "Dans le menu de période, choisissez Toutes les semaines.",
      image: image(
        "fr/celcat/semaines.png",
        104627,
        969,
        661,
        "Menu de sélection des semaines Celcat",
        "Sélectionnez toutes les semaines.",
      ),
    },
    {
      title: "Copiez le lien ICS",
      description:
        "Faites un clic droit sur ICS, puis choisissez Copier l'adresse du lien.",
      image: image(
        "fr/celcat/ics.png",
        17175,
        389,
        176,
        "Lien ICS dans Celcat",
        "Copiez l'adresse du lien ICS.",
      ),
    },
  ],
  generic: [
    {
      title: "Affichez votre emploi du temps",
      description:
        "Ouvrez la page de votre emploi du temps sur le site ou l'intranet de votre établissement.",
      image: image(
        "fr/generic/calendrier.png",
        54779,
        1500,
        934,
        "Exemple d'emploi du temps universitaire",
        "Affichez votre emploi du temps.",
      ),
    },
    {
      title: "Exportez le calendrier",
      description:
        "Cherchez l'option d'export iCal ou ICS et sélectionnez toute votre période universitaire si nécessaire.",
    },
    {
      title: "Copiez l'URL",
      description:
        "Copiez l'adresse du lien iCal ou ICS généré afin de l'ajouter dans TimeCalendar.",
    },
  ],
}

const enPages: Record<ProviderSlug, readonly ExportGuidePageV1[]> = {
  ade: [
    {
      title: "Select your groups",
      description:
        "In the left side of ADE, select every group and class you attend.",
      image: image(
        "en/ade/groups.png",
        54779,
        1500,
        934,
        "Group list in ADE",
        "Select all your groups on the left.",
      ),
    },
    {
      title: "Open the export tool",
      description: "Select the calendar export icon in the lower-left corner.",
      image: image(
        "en/ade/export.png",
        11098,
        582,
        224,
        "ADE export icon",
        "Select the calendar icon.",
      ),
    },
    {
      title: "Configure the date range",
      description:
        "Choose the start and end dates of your academic year, then generate the URL.",
      image: image(
        "en/ade/range.png",
        54079,
        582,
        351,
        "ADE date range dialog",
        "Choose the start and end dates.",
      ),
    },
    {
      title: "Copy the URL",
      description:
        "Copy the generated iCal link address so you can add it to TimeCalendar.",
      image: image(
        "en/ade/url-2.png",
        19173,
        714,
        349,
        "iCal URL generated by ADE",
        "Copy the displayed link address.",
      ),
    },
  ],
  hplanning: [
    {
      title: "Open the export tool",
      description:
        "Open your timetable from Classes, then select the Agenda icon in the top-right corner.",
      image: image(
        "en/hplanning/export.png",
        28429,
        340,
        231,
        "Agenda icon in Hyperplanning",
        "Select the Agenda icon.",
      ),
    },
    {
      title: "Copy the URL",
      description:
        "Keep All published weeks selected, then copy the URL shown in the text area.",
      image: image(
        "en/hplanning/url-2.png",
        33672,
        440,
        481,
        "Hyperplanning export dialog",
        "Select all published weeks and copy the URL.",
      ),
    },
  ],
  celcat: [
    {
      title: "Select your group",
      description: "In the upper-left corner, choose your group from the menu.",
      image: image(
        "en/celcat/groups.png",
        23142,
        940,
        478,
        "Celcat group selection menu",
        "Select your group.",
      ),
    },
    {
      title: "Select every week",
      description: "In the period menu, choose All weeks.",
      image: image(
        "en/celcat/weeks.png",
        104627,
        969,
        661,
        "Celcat week selection menu",
        "Select all weeks.",
      ),
    },
    {
      title: "Copy the ICS link",
      description: "Right-click ICS, then choose Copy link address.",
      image: image(
        "en/celcat/ics.png",
        17175,
        389,
        176,
        "ICS link in Celcat",
        "Copy the ICS link address.",
      ),
    },
  ],
  generic: [
    {
      title: "Display your timetable",
      description:
        "Open your timetable page on your institution's website or intranet.",
      image: image(
        "en/generic/calendar.png",
        54779,
        1500,
        934,
        "Example university timetable",
        "Display your timetable.",
      ),
    },
    {
      title: "Export the calendar",
      description:
        "Find the iCal or ICS export option and select your full academic period when necessary.",
    },
    {
      title: "Copy the URL",
      description:
        "Copy the generated iCal or ICS link address so you can add it to TimeCalendar.",
    },
  ],
}

/**
 * The pages of the share menu of ADE are drawings: no page of a school shows
 * this menu without an account.
 */
const frVariantPages: Record<
  ExportGuideVariantSlug,
  readonly ExportGuidePageV1[]
> = {
  "ade-share": [
    {
      title: "Affichez votre emploi du temps",
      description:
        "Connectez-vous au site de votre établissement, puis cochez vos groupes à gauche. Vos cours doivent s'afficher.",
      image: image(
        "fr/ade-share/groupes.png",
        22760,
        1200,
        750,
        "Emploi du temps ADE avec des cases à cocher à gauche",
        "Cochez vos groupes à gauche.",
      ),
    },
    {
      title: "Ouvrez le partage",
      description:
        "Appuyez sur l'icône de partage en haut, puis choisissez « Agenda ». « Générer une URL » donne un autre lien, qui ne marche pas ici.",
      image: image(
        "fr/ade-share/partage.png",
        33112,
        1200,
        495,
        "Menu de partage d'ADE avec le choix « Agenda »",
        "Ouvrez le partage, puis « Agenda ».",
      ),
    },
    {
      title: "Copiez le lien",
      description:
        "Appuyez sur « Copier le lien », puis revenez dans TimeCalendar pour le coller.",
      image: image(
        "fr/ade-share/lien.png",
        36413,
        1200,
        585,
        "Fenêtre d'ADE avec le bouton « Copier le lien »",
        "Appuyez sur « Copier le lien ».",
      ),
    },
  ],
  "ade-export": frPages.ade,
  "celcat-mail": [
    {
      title: "Ouvrez la page « iCalendar »",
      description:
        "Votre établissement a une page « iCalendar » à part, souvent nommée « CELCAT iCalendar Feed ». Indiquez-y votre adresse e-mail étudiante.",
      image: image(
        "fr/celcat-mail/demande.png",
        38583,
        1200,
        750,
        "Page iCalendar de Celcat avec un champ pour l'adresse e-mail",
        "Indiquez votre adresse e-mail étudiante (1).",
      ),
    },
    {
      title: "Copiez le lien reçu par e-mail",
      description:
        "Ouvrez le message dans votre boîte étudiante et copiez le lien qui se termine par « .ics ». Il peut se trouver dans les indésirables.",
      image: image(
        "fr/celcat-mail/demande.png",
        38583,
        1200,
        750,
        "Message de Celcat avec un lien qui se termine par « .ics »",
        "Copiez le lien du message (2).",
      ),
    },
  ],
  "celcat-list": frPages.celcat,
}

const enVariantPages: Record<
  ExportGuideVariantSlug,
  readonly ExportGuidePageV1[]
> = {
  "ade-share": [
    {
      title: "Display your timetable",
      description:
        "Sign in to your institution's site, then check your groups on the left. Your classes should show.",
      image: image(
        "en/ade-share/groups.png",
        22760,
        1200,
        750,
        "ADE timetable with checkboxes on the left",
        "Check your groups on the left.",
      ),
    },
    {
      title: "Open the share menu",
      description:
        "Press the share icon at the top, then choose “Agenda”. “Générer une URL” gives another link, which does not work here.",
      image: image(
        "en/ade-share/share.png",
        33112,
        1200,
        495,
        "ADE share menu with the “Agenda” choice",
        "Open the share menu, then “Agenda”.",
      ),
    },
    {
      title: "Copy the link",
      description:
        "Press “Copier le lien”, then come back to TimeCalendar to paste it.",
      image: image(
        "en/ade-share/link.png",
        36413,
        1200,
        585,
        "ADE window with the “Copier le lien” button",
        "Press “Copier le lien”.",
      ),
    },
  ],
  "ade-export": enPages.ade,
  "celcat-mail": [
    {
      title: "Open the “iCalendar” page",
      description:
        "Your institution has a separate “iCalendar” page, often named “CELCAT iCalendar Feed”. Enter your student email address there.",
      image: image(
        "en/celcat-mail/request.png",
        38583,
        1200,
        750,
        "Celcat iCalendar page with a field for the email address",
        "Enter your student email address (1).",
      ),
    },
    {
      title: "Copy the link you receive by email",
      description:
        "Open the message in your student mailbox and copy the link that ends with “.ics”. It may be in the spam folder.",
      image: image(
        "en/celcat-mail/request.png",
        38583,
        1200,
        750,
        "Celcat message with a link that ends with “.ics”",
        "Copy the link of the message (2).",
      ),
    },
  ],
  "celcat-list": enPages.celcat,
}

const labels = {
  fr: {
    ade: "ADE",
    hplanning: "Hyperplanning",
    celcat: "Celcat",
    generic: "Autre emploi du temps",
  },
  en: {
    ade: "ADE",
    hplanning: "Hyperplanning",
    celcat: "Celcat",
    generic: "Other timetable",
  },
} as const

const pagesOf = { fr: frPages, en: enPages }
const variantPages = { fr: frVariantPages, en: enVariantPages }
type VariantName = keyof typeof EXPORT_GUIDE_VARIANT_SLUGS
const VARIANTS: Record<VariantName, readonly ExportGuideVariantSlug[]> =
  EXPORT_GUIDE_VARIANT_SLUGS
const VARIANT_NAMES = Object.keys(VARIANTS) as VariantName[]

const provider = (
  slug: string,
  label: string,
  selectable: boolean,
  pages: readonly ExportGuidePageV1[],
): ExportGuideProviderV1 => ({
  slug,
  label,
  kind: EXPORT_GUIDE_PROVIDER_KIND,
  selectable,
  compatibility: {
    minClientSchema: EXPORT_GUIDE_SCHEMA_VERSION,
    maxClientSchema: EXPORT_GUIDE_SCHEMA_VERSION,
  },
  pages,
})

export const createInitialExportGuideCatalogue = (
  locale: ExportGuideLocale,
): ExportGuideCatalogueV1 => ({
  schemaVersion: EXPORT_GUIDE_SCHEMA_VERSION,
  catalogueVersion: INITIAL_EXPORT_GUIDE_VERSION,
  locale,
  providers: [
    ...INITIAL_EXPORT_GUIDE_PROVIDER_SLUGS.map((slug) =>
      provider(slug, labels[locale][slug], true, pagesOf[locale][slug]),
    ),
    ...VARIANT_NAMES.flatMap((name) =>
      VARIANTS[name].map((slug) =>
        provider(slug, labels[locale][name], false, variantPages[locale][slug]),
      ),
    ),
  ],
})
