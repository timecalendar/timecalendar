import type { ImportRecoveryTexts } from "."

export const en: ImportRecoveryTexts = {
  reasons: {
    page: {
      title: "This link opens a page, not your calendar",
      body: "",
    },
    login_page: {
      title: "This link opens a sign-in page",
      body: "Sign in on your school’s site first, then copy the calendar link from your timetable.",
    },
    login_code: {
      title: "This QR code opens your account",
      body: "It signs you in, it does not share your timetable. Do not show it to anyone. We did not save it.",
    },
    empty: {
      title: "The link is empty",
      body: "Copy the calendar link on your school’s site, then paste it here.",
    },
    not_a_link: {
      title: "This text is not a link",
      body: "The calendar link starts with “https://” or “webcal://”.",
    },
    two_links: {
      title: "You pasted two links",
      body: "Keep only the one of your timetable. You can add the other one afterwards.",
    },
    ade_link_too_early: {
      title: "The link was copied too early",
      body: "ADE had not finished writing it. Wait until the whole link shows, then copy it.",
    },
    cut_link: {
      title: "The end of the link is missing",
      body: "Copy all of it with the copy button or a long press, without typing it by hand.",
    },
    nothing_selected: {
      title: "No group is chosen in this link",
      body: "Choose your group in ADE first. Once your classes show, copy a new link.",
    },
    file: {
      title: "This link opens a document",
      body: "A PDF or a picture does not follow room and time changes. We need the calendar link.",
    },
    guide_example: {
      title: "This link is the example from our guide",
      body: "Follow the same steps on your school’s site to get your own.",
    },
    not_a_calendar: {
      title: "This link does not open a calendar",
      body: "The site answered, but without a timetable. The calendar link is in another place.",
    },
    unknown_site: {
      title: "We cannot find this site",
      body: "A letter of the link may be wrong, or the site only opens from your school. Copy the link again with the copy button.",
    },
    link_refused: {
      title: "Your school refuses this link",
      body: "It may have expired. Create a new one: the old one will not work again.",
    },
    no_classes: {
      title: "This link has no classes",
      body: "Check that your classes show on your school’s site, with your group and dates that cover the year. Then copy a new link.",
    },
    empty_groups: {
      title: "We found no classes for this choice",
      body: "Choose other groups, or come back once your school has published their timetable.",
    },
    school_not_answering: {
      title: "Your school’s site is not answering",
      body: "It is not your fault. Your link stays here: try again in a few minutes.",
    },
    school_closed: {
      title: "Your school’s site is closed for now",
      body: "This happens at night and during the holidays. Keep your link and try again when it reopens.",
    },
    school_only: {
      title: "Your school’s calendar links are empty",
      body: "They contain no classes. Only your school can repair them.",
    },
    unknown: {
      title: "We could not read this link",
      body: "Check that it is the calendar link, then copy it again.",
    },
  },
  again:
    "This link has the same problem as the last one. Follow the steps one by one.",
  sameLink: "This is the link that has just failed. Paste the new one.",
  comparison: {
    pasted: "You pasted",
    needed: "We need",
    neededAny: "an “iCal” or “.ics” link",
  },
  guides: {
    ade_share: {
      screen: "Checkboxes on the left, share icon at the top",
      steps: [
        "Show your timetable, then open the share menu at the top.",
        "Choose “Agenda”, not “Générer une URL”.",
        "Press “Copier le lien”.",
      ],
      hint: "No share icon? Your school may have turned the export off.",
    },
    ade_export: {
      screen: "Folders on the left, icons at the bottom",
      steps: [
        "Show your timetable, then open the export at the bottom left.",
        "Choose the dates of your year, then “Générer URL”.",
        "Wait until the link shows, then copy it.",
      ],
      hint: "No export icon? Your school may have turned it off.",
    },
    hyperplanning: {
      screen: "Hyperplanning",
      steps: [
        "Show your timetable, then open the calendar at the top right.",
        "Keep “Toutes les semaines publiées” and copy the address.",
      ],
      hint: "No calendar icon? Your school has turned the export off.",
    },
    celcat_mail: {
      screen: "Celcat, search on the left",
      steps: [
        "Open your school’s “iCalendar” page and enter your student email address.",
        "Open the message you receive and copy the link that ends with “.ics”.",
      ],
      hint: "You cannot find this page? Search for “iCalendar” on your school’s site, or ask the student office.",
    },
    celcat_list: {
      screen: "Celcat, list at the top left",
      steps: [
        "Choose your group in the list, then “Toutes les semaines”.",
        "Copy the address of the “ICS” link: right click on a computer, long press on a phone.",
      ],
      hint: "No “ICS” link? Your school may not have turned it on.",
    },
    ypareo: {
      screen: "NetYPareo",
      steps: ["Scroll below your timetable and copy the link shown there."],
      hint: "No link below the timetable? Your school has not turned it on.",
    },
    other: {
      screen: "Another site",
      steps: [
        "Near your timetable, look for “iCal”, “Exporter”, “S’abonner” or “Agenda”.",
        "Copy the link you get. It often ends with “.ics”.",
      ],
      hint: "None of these? Ask the student office for the iCal link.",
    },
  },
  pictures: {
    "ade-share": "ADE: the share icon at the top, then “Agenda” in the menu",
    "ade-copy": "ADE: the link and the “Copier le lien” button",
    "ade-export":
      "ADE: the export icon, a calendar with an arrow, at the bottom left",
    "ade-generate":
      "ADE: the dates, the “Générer URL” button, then the link shown below",
    hyperplanning:
      "Hyperplanning: the calendar icon at the top right, then the address to copy",
    "celcat-mail":
      "Celcat: the “Email” field, then the message received with the link",
    "celcat-list":
      "Celcat: the “Toutes les semaines” choice, then the “ICS” link above",
    ypareo: "NetYPareo: the link below the timetable",
    other: "A timetable with the buttons iCal, Exporter and S’abonner",
    "screen-ade-share": "Checkboxes on the left and a share icon at the top",
    "screen-ade-export":
      "Folders on the left and a row of icons at the bottom left",
    "screen-hyperplanning": "A calendar icon above the timetable",
    "screen-celcat": "A blue banner and a list of choices on the left",
    "screen-celcat-list": "A list of groups at the top left, above the classes",
    "screen-ypareo": "An orange banner above the timetable",
  },
  chooser: {
    title: "Which screen looks like yours?",
    change: "My screen is different",
  },
  where: "Where to find the right link",
  openPage: "Open my timetable",
  paste: {
    label: "New link",
    button: "Paste the link",
    submit: "Import",
    empty: "Paste your link first.",
    notALink:
      "The text you copied is not a link. Copy the calendar link first.",
    pending:
      "We are opening your calendar. Some schools take a few seconds to answer.",
  },
  otherGroups: "Choose other groups",
  tryAgain: {
    button: "Try again",
    stillNot:
      "Still no answer. Keep your link and come back later, or add your next classes by hand.",
    groups:
      "It is not your fault. Try again later, or add your next classes by hand.",
    otherLink: "Paste another link",
  },
  noLink: {
    addByHand: "Add my classes by hand",
    addByHandBody: "Your reminders and tasks work with them too.",
    copyMessage: "Copy a message for my school",
    copyMessageBody: "It is in French, ready to send to the student office.",
    copied: "Message copied",
    message:
      "Bonjour,\n\nJe voudrais afficher mon emploi du temps dans mon application de calendrier. Le lien iCalendar proposé par notre site ne renvoie aucun cours.\n\nPourriez-vous activer l’export iCalendar pour les étudiants, ou m’indiquer le bon lien ?\n\nMerci d’avance.",
    otherLink: "Try another link",
  },
}
