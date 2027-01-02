/**
 * The schools that AddMissingSchools1797000000000 adds. Frozen with it: correct a
 * school in a new migration. Facts come from the official pages of each school,
 * read in December 2026.
 */
export type MissingSchool = {
  code: string
  name: string
  seoUrl: string
  siteUrl: string
  imageUrl: string
  imageUrlDark: string | null
  intranetUrl: string
  assistant: string
  profile: {
    description: string
    campuses: { name: string; location: string }[]
    formations: string[]
    studentCount: number | null
    domains: string[]
    excellenceTitle: string
    excellenceDescription: string
    tags: string[]
    campusLocationContext: string
  }
}

export const MISSING_SCHOOLS: MissingSchool[] = [
  {
    code: "agromontpellier",
    name: "L'Institut Agro Montpellier",
    seoUrl: "/ecoles/institut-agro-montpellier",
    siteUrl: "https://www.institut-agro-montpellier.fr/",
    imageUrl: "/schools/agromontpellier.png",
    imageUrlDark: "/schools/agromontpellier-dark.png",
    intranetUrl: "https://edt.institut-agro-montpellier.fr/direct/",
    assistant: "generic",
    profile: {
      description:
        "Grande école d'agronomie née en 1842 dans l'Ain et installée à Montpellier depuis 1871, sur le campus de La Gaillarde. Longtemps connue sous le nom de Montpellier SupAgro, elle appartient à L'Institut Agro depuis sa création en 2020. Elle forme des ingénieurs, des œnologues et des spécialistes des agricultures méditerranéennes et tropicales, et compte 24 % d'étudiants internationaux.",
      campuses: [
        {
          name: "Campus de La Gaillarde",
          location:
            "Montpellier : site principal de 27 hectares, près du centre historique",
        },
        {
          name: "Campus de Lavalette",
          location: "Nord de Montpellier : Pôle Tropiques et Méditerranée",
        },
        {
          name: "Campus de Florac",
          location: "Florac (Lozère), dans le parc national des Cévennes",
        },
        {
          name: "Domaine du Chapitre",
          location: "Villeneuve-lès-Maguelone (Hérault) : domaine viticole",
        },
        {
          name: "Domaine du Merle",
          location: "Salon-de-Provence (Bouches-du-Rhône) : élevage ovin",
        },
      ],
      formations: [
        "Diplôme d'ingénieur Agronomie",
        "Diplôme d'ingénieur SAADS",
        "Bachelor agro",
        "Master Sciences de la vigne et du vin",
        "Diplôme national d'œnologue",
        "Licence professionnelle Commerce des vins",
      ],
      studentCount: 1600,
      domains: [
        "Agronomie",
        "Vigne et vin",
        "Agroalimentaire",
        "Environnement et biodiversité",
        "Agricultures du Sud",
      ],
      excellenceTitle:
        "Vigne et vin, avec un domaine viticole appartenant à l'école",
      excellenceDescription:
        "Le Pôle Vigne et Vin, sur le campus de La Gaillarde, coordonne formation, recherche et transfert. L'école prépare au diplôme national d'œnologue et à un master européen de viticulture et œnologie. Elle possède depuis 1968 le domaine viticole du Chapitre.",
      tags: [
        "Agronomie",
        "Viticulture",
        "Œnologie",
        "Ingénieur",
        "Agro tropicale",
        "Ex SupAgro",
      ],
      campusLocationContext: "Situé en Occitanie, à Montpellier et à Florac",
    },
  },
  {
    code: "enscrennes",
    name: "ENSC Rennes",
    seoUrl: "/ecoles/ensc-rennes",
    siteUrl: "https://www.ensc-rennes.fr/",
    imageUrl: "/schools/enscrennes.png",
    imageUrlDark: "/schools/enscrennes-dark.png",
    intranetUrl: "https://planning.ensc-rennes.fr/direct/",
    assistant: "ade",
    profile: {
      description:
        "Fondée en 1919 à l'initiative de la chambre de commerce et d'industrie, l'ENSC Rennes est une école publique d'ingénieurs chimistes installée sur le campus de Beaulieu. Elle compte environ 500 étudiants, des cycles préparatoires intégrés au doctorat. Membre de la Fédération Gay-Lussac, elle pilote le programme Chimie Shanghai.",
      campuses: [
        {
          name: "Campus de Beaulieu",
          location:
            "Rennes, 11 allée de Beaulieu : 3 hectares arborés et 13 500 m2 de bâtiments",
        },
      ],
      formations: [
        "Diplôme d'ingénieur chimiste",
        "Cycle préparatoire intégré",
        "Cycle international Chem.I.St",
        "Cycle intégré Tremplin Ingénieur",
        "Master Chimie moléculaire",
        "Master Qualité et traitement de l'eau",
      ],
      studentCount: 500,
      domains: [
        "Chimie moléculaire et synthèse organique",
        "Procédés et analyse pour l'environnement",
        "Bioprocédés et biotransformations",
        "Matériaux fonctionnels et durables",
        "Traitement de l'eau",
      ],
      excellenceTitle: "Chimie pour l'environnement, la santé et les matériaux",
      excellenceDescription:
        "Ses 5 équipes de recherche font partie de l'Institut des Sciences Chimiques de Rennes, partagé avec le CNRS, l'Université de Rennes et l'INSA Rennes. En 2025, l'école comptait 160 publications et 58 familles de brevets actifs.",
      tags: [
        "Chimie",
        "École d'ingénieurs",
        "Prépa intégrée",
        "Gay-Lussac",
        "Chimie Shanghai",
        "EUR-ACE",
      ],
      campusLocationContext:
        "Située en Bretagne, sur le campus de Beaulieu à Rennes",
    },
  },
  {
    code: "ensea",
    name: "ENSEA",
    seoUrl: "/ecoles/ensea",
    siteUrl: "https://www.ensea.fr/",
    imageUrl: "/schools/ensea.png",
    imageUrlDark: null,
    intranetUrl: "https://ade.ensea.fr/direct/",
    assistant: "ade",
    profile: {
      description:
        "L'ENSEA est une école publique d'ingénieurs installée à Cergy et créée en 1952. Elle forme en trois ans des ingénieurs généralistes de l'électronique, de l'informatique et des télécommunications, sous statut étudiant ou en apprentissage. Elle propose aussi un bachelor post-bac, Human-IT, qui mêle sciences de l'ingénieur et sciences humaines.",
      campuses: [
        {
          name: "Campus de Cergy",
          location:
            "Cergy (Val-d'Oise), avenue du Ponceau, à 10 minutes à pied du RER A Cergy-Préfecture",
        },
      ],
      formations: [
        "Diplôme d'ingénieur ENSEA",
        "Diplôme d'ingénieur Électronique et informatique industrielle en alternance",
        "Bachelor Human-IT",
        "Master Informatique et ingénierie des systèmes complexes",
        "Mastère Spécialisé AASP (audio et acoustique)",
        "Mastère Spécialisé EDESI",
      ],
      studentCount: 780,
      domains: [
        "Électronique et systèmes embarqués",
        "Informatique",
        "Réseaux et télécommunications",
        "Signal et intelligence artificielle",
        "Mécatronique et automatique",
      ],
      excellenceTitle: "Électronique, signal et systèmes intelligents",
      excellenceDescription:
        "L'école partage avec CY Cergy Paris Université et le CNRS le laboratoire ETIS (UMR 8051), fondé en 1990, qui réunit 170 membres sur l'IA, la 6G et la robotique. En 3e année, les élèves ingénieurs choisissent parmi 8 spécialités, et plus de 30 doubles diplômes leur sont ouverts.",
      tags: [
        "École d'ingénieurs",
        "Électronique",
        "Informatique",
        "Télécoms",
        "Apprentissage",
        "École publique",
      ],
      campusLocationContext:
        "Située à Cergy, en Île-de-France, au nord-ouest de Paris",
    },
  },
  {
    code: "escom",
    name: "ESCOM Chimie",
    seoUrl: "/ecoles/escom-chimie",
    siteUrl: "https://www.escom.fr/",
    imageUrl: "/schools/escom.png",
    imageUrlDark: "/schools/escom-dark.png",
    intranetUrl: "https://escom-annee-en-cours.pronote-campus.net/hp/etudiant",
    assistant: "hplanning",
    profile: {
      description:
        "L'ESCOM Chimie est une école d'ingénieurs chimistes en cinq ans après le bac, fondée à Paris en 1957. Passée par Cergy-Pontoise, elle est installée depuis 2008 à Compiègne, sur le campus de Royallieu partagé avec l'Université de technologie de Compiègne (UTC). Association à but non lucratif labellisée EESPIG, elle délivre un diplôme d'ingénieur habilité par la CTI.",
      campuses: [
        {
          name: "Campus de Royallieu",
          location:
            "Compiègne (Oise), à l'entrée de la ville, partagé avec l'UTC : cours, laboratoires, résidences, restaurants et halle des sports",
        },
      ],
      formations: [
        "Classe préparatoire intégrée Physique Chimie",
        "Diplôme d'ingénieur Chimie",
        "Diplôme d'ingénieur Chimie en alternance",
        "Parcours Matériaux et formulation",
        "Parcours Chimie et sciences du vivant",
        "Parcours Procédés durables",
      ],
      studentCount: 600,
      domains: [
        "Chimie organique et chimie fine",
        "Formulation et matériaux",
        "Chimie et sciences du vivant",
        "Génie des procédés durables",
        "Chimie verte",
      ],
      excellenceTitle: "Chimie verte et formulation",
      excellenceDescription:
        "L'école partage avec l'UTC l'équipe de recherche TIMR, consacrée à la transformation de la matière renouvelable. Elle fait partie des 20 écoles de la Fédération Gay-Lussac et propose 12 options de dernière année, dont plusieurs avec un master de l'UTC ou de l'UPJV d'Amiens.",
      tags: [
        "École d'ingénieurs",
        "Chimie",
        "Prépa intégrée",
        "Alternance",
        "EESPIG",
        "Post-bac",
      ],
      campusLocationContext:
        "Située à Compiègne, dans les Hauts-de-France, à une heure de Paris",
    },
  },
  {
    code: "grenobleinp",
    name: "Grenoble INP - UGA",
    seoUrl: "/ecoles/grenoble-inp",
    siteUrl: "https://www.grenoble-inp.fr/",
    imageUrl: "/schools/grenobleinp.png",
    imageUrlDark: "/schools/grenobleinp-dark.png",
    intranetUrl: "https://edt.grenoble-inp.fr/",
    assistant: "ade",
    profile: {
      description:
        "Grenoble INP - UGA est l'institut d'ingénierie et de management de l'Université Grenoble Alpes. Né en 1898 avec l'Institut d'électrotechnique, il réunit aujourd'hui huit écoles publiques : Ense3, Ensimag, Esisar, Génie industriel, Pagora, Phelma, Polytech Grenoble et Grenoble IAE. Il anime aussi la Prépa des INP, un cycle préparatoire intégré, à Grenoble et à Valence.",
      campuses: [
        {
          name: "Domaine universitaire",
          location:
            "Saint-Martin-d'Hères, à côté de Grenoble : Ensimag, Pagora, Polytech Grenoble et Grenoble IAE",
        },
        {
          name: "Grenoble, avenue des Martyrs",
          location:
            "Grenoble : Ense3, école de l'énergie, de l'eau et de l'environnement",
        },
        {
          name: "Grenoble, Minatec",
          location:
            "Grenoble, parvis Louis Néel : Phelma, école de physique, électronique et matériaux",
        },
        {
          name: "Grenoble, avenue Félix Viallet",
          location: "Grenoble : école de Génie industriel",
        },
        {
          name: "Valence",
          location:
            "Valence (Drôme) : Esisar, école des systèmes avancés et réseaux, et campus de Grenoble IAE",
        },
      ],
      formations: [
        "Diplôme d'ingénieur Ensimag",
        "Diplôme d'ingénieur Phelma",
        "Diplôme d'ingénieur Ense3",
        "Diplôme d'ingénieur Génie industriel",
        "Master Management stratégique des achats",
        "La Prépa des INP",
      ],
      studentCount: 7500,
      domains: [
        "Énergie, eau et environnement",
        "Informatique et mathématiques appliquées",
        "Physique, électronique et matériaux",
        "Génie industriel",
        "Management",
      ],
      excellenceTitle: "Énergie, micro et nanotechnologies, numérique",
      excellenceDescription:
        "L'institut s'appuie sur 34 laboratoires, dont 27 en sciences et technologie avec le CEA, le CNRS, Inria et l'UGA, et sur 21 plateformes technologiques. Il pilote l'institut Carnot Énergies du futur. Chaque année, 1 310 ingénieurs sont diplômés et 170 thèses soutenues (chiffres d'octobre 2026).",
      tags: [
        "Écoles d'ingénieurs",
        "Management",
        "Énergie",
        "Numérique",
        "Prépa intégrée",
        "Apprentissage",
      ],
      campusLocationContext:
        "Situé à Grenoble et à Valence, en Auvergne-Rhône-Alpes",
    },
  },
  {
    code: "insalyon",
    name: "INSA Lyon",
    seoUrl: "/ecoles/insa-lyon",
    siteUrl: "https://www.insa-lyon.fr/",
    imageUrl: "/schools/insalyon.png",
    imageUrlDark: "/schools/insalyon-dark.png",
    intranetUrl: "https://ade-outils.insa-lyon.fr/",
    assistant: "generic",
    profile: {
      description:
        "Fondé en 1957 par Gaston Berger et Jean Capelle, l'INSA Lyon fait partie du Groupe INSA. Cet établissement public forme des ingénieurs en cinq ans après le bac, sur le campus de La Doua à Villeurbanne et sur un second site à Oyonnax. Après deux années communes, les élèves choisissent l'une des neuf spécialités.",
      campuses: [
        {
          name: "Campus LyonTech-La Doua",
          location:
            "Villeurbanne, au nord-est de Lyon : site principal, 11 résidences, bibliothèque Marie Curie",
        },
        {
          name: "Campus d'Oyonnax",
          location:
            "Oyonnax (Ain), dans la vallée de la plasturgie : enseignements du département génie mécanique",
        },
      ],
      formations: [
        "Diplôme d'ingénieur Informatique",
        "Diplôme d'ingénieur Génie mécanique",
        "Diplôme d'ingénieur Génie civil et urbanisme",
        "Diplôme d'ingénieur Génie électrique",
        "Diplôme d'ingénieur Télécommunications",
        "Diplôme d'ingénieur Biotechnologies et bioinformatique",
      ],
      studentCount: 6100,
      domains: [
        "Informatique et télécommunications",
        "Génie mécanique et matériaux",
        "Génie civil et urbanisme",
        "Énergie, électricité et environnement",
        "Biotechnologies et bioinformatique",
      ],
      excellenceTitle: "Neuf spécialités d'ingénieur et 22 laboratoires",
      excellenceDescription:
        "Les 22 laboratoires, liés notamment au CNRS, à l'Inserm et à Inria, travaillent sur l'énergie, l'environnement, le numérique, la santé et les transports ; 130 doctorats sont délivrés chaque année. Des sections permettent d'étudier en pratiquant théâtre, musique, danse ou sport de haut niveau.",
      tags: [
        "École d'ingénieurs",
        "Groupe INSA",
        "Post-bac",
        "Établissement public",
        "Campus La Doua",
        "Apprentissage",
      ],
      campusLocationContext:
        "Situé à Villeurbanne, aux portes de Lyon, en Auvergne-Rhône-Alpes",
    },
  },
  {
    code: "insarennes",
    name: "INSA Rennes",
    seoUrl: "/ecoles/insa-rennes",
    siteUrl: "https://www.insa-rennes.fr/",
    imageUrl: "/schools/insarennes.png",
    imageUrlDark: "/schools/insarennes-dark.png",
    intranetUrl: "https://ade.insa-rennes.fr/direct/",
    assistant: "ade",
    profile: {
      description:
        "École publique d'ingénieurs créée en 1966 à Rennes et membre du Groupe INSA, l'INSA Rennes forme en cinq ans après le bac : deux années communes, puis trois dans l'une de ses 8 spécialités, dont deux par apprentissage. Son campus arboré de 17 hectares, à Beaulieu, compte 820 chambres et plus de 60 clubs et associations.",
      campuses: [
        {
          name: "Campus de Beaulieu",
          location:
            "Rennes, à 10 minutes du centre : 17 hectares, 820 chambres, restaurant universitaire et bibliothèque",
        },
      ],
      formations: [
        "Diplôme d'ingénieur Génie civil et urbain",
        "Diplôme d'ingénieur Informatique",
        "Diplôme d'ingénieur Mathématiques appliquées",
        "Diplôme d'ingénieur Génie mécanique et automatique",
        "Diplôme d'ingénieur Génie physique et matériaux",
        "Diplôme d'ingénieur Électronique et télécommunications",
      ],
      studentCount: 1900,
      domains: [
        "Informatique et mathématiques",
        "Électronique et télécommunications",
        "Génie civil et urbain",
        "Génie mécanique et automatique",
        "Physique et matériaux",
      ],
      excellenceTitle: "Numérique, électronique et photonique",
      excellenceDescription:
        "L'école participe à 7 laboratoires, dont 5 unités mixtes avec le CNRS : FOTON (optique), IETR (électronique et numérique), IRISA (informatique), IRMAR (mathématiques) et ISCR (chimie). Tous ses diplômes d'ingénieur portent le label européen EUR-ACE.",
      tags: [
        "École d'ingénieurs",
        "Groupe INSA",
        "Post-bac",
        "Apprentissage",
        "Rock'n Solex",
        "EUR-ACE",
      ],
      campusLocationContext:
        "Situé en Bretagne, sur le campus scientifique de Beaulieu à Rennes",
    },
  },
  {
    code: "insarouen",
    name: "INSA Rouen Normandie",
    seoUrl: "/ecoles/insa-rouen-normandie",
    siteUrl: "https://www.insa-rouen.fr/",
    imageUrl: "/schools/insarouen.png",
    imageUrlDark: "/schools/insarouen-dark.png",
    intranetUrl: "https://edt.insa-rouen.fr/",
    assistant: "generic",
    profile: {
      description:
        "Créé en 1985, l'INSA Rouen Normandie est une école publique d'ingénieurs du Groupe INSA, installée au Madrillet, à Saint-Étienne-du-Rouvray, au sud de Rouen. Elle forme en cinq ans et diplôme environ 400 ingénieurs par an dans dix spécialités, dont cinq ouvertes à l'apprentissage.",
      campuses: [
        {
          name: "Campus du Madrillet",
          location:
            "Saint-Étienne-du-Rouvray, près de Rouen, site principal de l'école",
        },
        {
          name: "Campus Frissard",
          location:
            "Le Havre, sur les quais, spécialité Génie civil et constructions durables",
        },
        {
          name: "Campus de l'Espace",
          location:
            "Vernon, formation Performance numérique industrielle avec l'ITII Normandie",
        },
      ],
      formations: [
        "Diplôme d'ingénieur Informatique et technologies de l'information",
        "Diplôme d'ingénieur Génie civil et urbain",
        "Diplôme d'ingénieur Chimie et génie chimique",
        "Diplôme d'ingénieur Mécanique",
        "Diplôme d'ingénieur Mathématiques appliquées",
        "Diplôme d'ingénieur Génie énergétique",
      ],
      studentCount: 2000,
      domains: [
        "Informatique et mathématiques",
        "Chimie et génie des procédés",
        "Mécanique",
        "Énergie",
        "Génie civil",
      ],
      excellenceTitle: "Huit laboratoires, de la combustion à l'éolien en mer",
      excellenceDescription:
        "L'école s'appuie sur huit laboratoires, dont quatre communs avec le CNRS. Le CORIA (énergie et combustion) et le laboratoire de mathématiques étudient les éoliennes de demain avec Siemens Gamesa. Depuis 2024, la chaire Éole, créée avec la même entreprise, forme les élèves à ce secteur.",
      tags: [
        "École d'ingénieurs",
        "Groupe INSA",
        "Apprentissage",
        "Énergie",
        "Génie civil",
        "Informatique",
      ],
      campusLocationContext:
        "Situé en Normandie, au sud de Rouen, avec des sites au Havre et à Vernon",
    },
  },
  {
    code: "inspebretagne",
    name: "INSPÉ de Bretagne",
    seoUrl: "/ecoles/inspe-bretagne",
    siteUrl: "https://www.inspe-bretagne.fr/",
    imageUrl: "/schools/inspebretagne.png",
    imageUrlDark: "/schools/inspebretagne-dark.png",
    intranetUrl: "https://ent.inspe-bretagne.fr/",
    assistant: "generic",
    profile: {
      description:
        "L'INSPÉ de Bretagne forme les futurs professeurs des écoles, enseignants du second degré et conseillers principaux d'éducation. Composante de l'Université de Bretagne Occidentale, il travaille avec les trois autres universités bretonnes et l'académie de Rennes, sur six sites, de Brest à Vannes.",
      campuses: [
        {
          name: "Site de Brest",
          location: "Brest, 8 rue d'Avranches, Centre Georges-Michel Thomas",
        },
        {
          name: "Site de Rennes",
          location:
            "Rennes, 153 rue Saint-Malo, avec la direction et les services centraux",
        },
        {
          name: "Site de Saint-Brieuc",
          location:
            "Saint-Brieuc, 20 rue Anatole France, site Madeleine Marzin",
        },
        {
          name: "Site de Quimper",
          location: "Quimper, au Pôle universitaire Pierre-Jakez Hélias",
        },
        {
          name: "Site de Vannes",
          location: "Vannes, 32 avenue Roosevelt",
        },
        {
          name: "Antenne de Lorient",
          location:
            "Lorient, à la Faculté de Lettres, Langues, Sciences Humaines et Sociales",
        },
      ],
      formations: [
        "Licence Professorat des écoles",
        "Licence Professorat des écoles parcours langue bretonne",
        "Master M2E Professorat des écoles",
        "Master M2E Professorat du second degré",
        "Master M2E Conseiller principal d'éducation",
        "Master MEEF Pratiques et ingénierie de la formation",
      ],
      studentCount: 1900,
      domains: [
        "Enseignement du premier degré",
        "Enseignement du second degré",
        "Encadrement éducatif",
        "Ingénierie de la formation",
        "Recherche en éducation",
      ],
      excellenceTitle: "Recherche en éducation et enseignement bilingue breton",
      excellenceDescription:
        "Son séminaire de recherche collaborative, le SERCEB, rassemble 120 chercheurs et 20 laboratoires, dont 7 unités mixtes de recherche. À Rennes, un parcours de licence prépare au concours de professeur des écoles bilingue français-breton.",
      tags: [
        "Enseignement",
        "Professeur des écoles",
        "CPE",
        "Langue bretonne",
        "Six sites",
        "UBO",
      ],
      campusLocationContext:
        "Implanté en Bretagne, sur six sites de Brest à Vannes",
    },
  },
  {
    code: "oniris",
    name: "Oniris VetAgroBio Nantes",
    seoUrl: "/ecoles/oniris-nantes",
    siteUrl: "https://www.oniris-nantes.fr/",
    imageUrl: "/schools/oniris.png",
    imageUrlDark: "/schools/oniris-dark.png",
    intranetUrl: "https://calendarfeed.oniris-nantes.fr/",
    assistant: "generic",
    profile: {
      description:
        "Oniris VetAgroBio est l'une des quatre écoles nationales vétérinaires de France et forme aussi des ingénieurs de l'alimentation et des biotechnologies. Elle est née en 2010, à Nantes, de la fusion de l'école vétérinaire, créée en 1979, et de l'école d'ingénieurs ENITIAA, créée en 1974. Elle dépend du ministère chargé de l'Agriculture.",
      campuses: [
        {
          name: "Campus Vétérinaire de la Chantrerie",
          location:
            "Nantes, 101 route de Gachet : formation vétérinaire et centre hospitalier universitaire vétérinaire",
        },
        {
          name: "Campus Ingénieur de la Géraudière",
          location:
            "Nantes, rue de la Géraudière : formations d'ingénieur et BTSA, halle de technologie alimentaire",
        },
      ],
      formations: [
        "Diplôme de docteur vétérinaire",
        "Diplôme d'ingénieur Alimentation et biotechnologies",
        "Cycle préparatoire intégré ingénieur",
        "BTSA BioQUALIM",
        "Master One Health-Emerge",
        "Master Biomédicaments et bioproduction",
      ],
      studentCount: 1200,
      domains: [
        "Médecine vétérinaire",
        "Sciences de l'alimentation",
        "Biotechnologies et bioproduction",
        "Génie des procédés",
        "Santé publique",
      ],
      excellenceTitle: "Santé animale, santé humaine et alimentation",
      excellenceDescription:
        "Les étudiants vétérinaires se forment dans l'hôpital universitaire du campus, qui soigne toutes les espèces, et les ingénieurs dans une halle technologique proche des conditions industrielles. En 2024, l'école a compté 284 publications et 31 projets nationaux.",
      tags: [
        "Vétérinaire",
        "Agroalimentaire",
        "École d'ingénieurs",
        "One Health",
        "Biotechnologies",
        "Prépa intégrée",
      ],
      campusLocationContext:
        "Située en Pays de la Loire, sur deux campus à Nantes",
    },
  },
  {
    code: "parisdauphine",
    name: "Université Paris Dauphine - PSL",
    seoUrl: "/universites/paris-dauphine",
    siteUrl: "https://dauphine.psl.eu/",
    imageUrl: "/schools/parisdauphine.png",
    imageUrlDark: "/schools/parisdauphine-dark.png",
    intranetUrl: "https://ade.dauphine.psl.eu/direct/",
    assistant: "ade",
    profile: {
      description:
        "Installée depuis 1968 dans l'ancien siège de l'OTAN, à la Porte Dauphine, cette université est spécialisée dans les sciences des organisations et de la décision : gestion, économie, droit, mathématiques, informatique, sciences sociales et journalisme. Grand établissement depuis 2004, elle fait partie des membres fondateurs de l'Université PSL (2010).",
      campuses: [
        {
          name: "Porte Dauphine",
          location:
            "Paris 16e, campus principal dans l'ancien siège de l'OTAN, avec une aile ouverte en 2025",
        },
        {
          name: "La Défense",
          location:
            "Quartier d'affaires de l'ouest parisien : formation continue",
        },
        {
          name: "Londres",
          location: "Royaume-Uni, campus ouvert en 2014",
        },
        {
          name: "Tunis",
          location: "Tunisie, campus ouvert en 2009",
        },
      ],
      formations: [
        "Licence Sciences des Organisations",
        "Licence Mathématiques et Informatique",
        "Master Finance",
        "Master MIAGE",
        "Master Droit des affaires",
        "Master Journalisme",
      ],
      studentCount: 11000,
      domains: [
        "Management",
        "Économie et finance",
        "Droit",
        "Mathématiques et informatique",
        "Sciences sociales et journalisme",
      ],
      excellenceTitle: "Gestion, finance et mathématiques de la décision",
      excellenceDescription:
        "En 2009, Dauphine a été la première université française à obtenir le label européen EQUIS, qui évalue les écoles de management. Elle compte 7 centres de recherche, dont 5 liés au CNRS, et 60 formations en alternance. Son école de journalisme, l'IPJ, a été fondée en 1978.",
      tags: [
        "Gestion",
        "Finance",
        "Économie",
        "Droit",
        "Mathématiques",
        "Alternance",
      ],
      campusLocationContext:
        "Située en Île-de-France, à la Porte Dauphine dans l'ouest de Paris",
    },
  },
  {
    code: "polytechsorbonne",
    name: "Polytech Sorbonne",
    seoUrl: "/ecoles/polytech-sorbonne",
    siteUrl: "https://www.polytech.sorbonne-universite.fr/",
    imageUrl: "/schools/polytechsorbonne.png",
    imageUrlDark: "/schools/polytechsorbonne-dark.png",
    intranetUrl: "https://polytech-sorbonne.adesoft.com/direct/",
    assistant: "ade",
    profile: {
      description:
        "École publique d'ingénieurs de Sorbonne Université, installée place Jussieu, dans le 5e arrondissement de Paris. Elle existe sous sa forme actuelle depuis 2005 et appartient au réseau Polytech, qui réunit 16 écoles. Elle propose un cycle préparatoire (PeiP) et sept spécialités d'ingénieur, de la robotique aux sciences de la Terre, dont deux en apprentissage.",
      campuses: [
        {
          name: "Campus Jussieu",
          location:
            "Paris 5e, place Jussieu, bâtiment Esclangon : l'école et ses enseignements",
        },
        {
          name: "Saint-Cyr-l'École",
          location:
            "Site de Sorbonne Université dans les Yvelines : serre géodésique inaugurée en 2025",
        },
      ],
      formations: [
        "Diplôme d'ingénieur Robotique",
        "Diplôme d'ingénieur Mathématiques appliquées et informatique",
        "Diplôme d'ingénieur Électronique et informatique",
        "Diplôme d'ingénieur Matériaux",
        "Diplôme d'ingénieur Agroalimentaire",
        "Cycle préparatoire PeiP",
      ],
      studentCount: 1100,
      domains: [
        "Robotique et génie mécanique",
        "Mathématiques et informatique",
        "Électronique",
        "Matériaux et agroalimentaire",
        "Sciences de la Terre",
      ],
      excellenceTitle: "Robotique et mathématiques appliquées",
      excellenceDescription:
        "L'école s'appuie sur des laboratoires de Sorbonne Université : l'ISIR en robotique, le LIP6 en informatique et le laboratoire Jacques-Louis Lions en mathématiques. Ses sept spécialités sont accréditées par la Commission des titres d'ingénieur (CTI) et portent le label européen EUR-ACE.",
      tags: [
        "École d'ingénieurs",
        "Robotique",
        "Informatique",
        "Matériaux",
        "Réseau Polytech",
        "Apprentissage",
      ],
      campusLocationContext:
        "Située en Île-de-France, place Jussieu au centre de Paris",
    },
  },
  {
    code: "sorbonnenouvelle",
    name: "Université Sorbonne Nouvelle (Paris 3)",
    seoUrl: "/universites/sorbonne-nouvelle",
    siteUrl: "https://www.sorbonne-nouvelle.fr/",
    imageUrl: "/schools/sorbonnenouvelle.png",
    imageUrlDark: "/schools/sorbonnenouvelle-dark.png",
    intranetUrl: "https://isorbonne.sorbonne-nouvelle.fr/ENT/",
    assistant: "ade",
    profile: {
      description:
        "Née en 1970 du partage de l'ancienne université de Paris, la Sorbonne Nouvelle est l'héritière de sa faculté des Lettres. Elle enseigne les langues, les littératures, le cinéma, le théâtre, la communication et la traduction, avec plus de 80 combinaisons majeure et mineure en licence. Son campus principal, Nation, a été inauguré en 2022 dans le 12e arrondissement de Paris.",
      campuses: [
        {
          name: "Campus Nation",
          location:
            "Paris 12e, avenue de Saint-Mandé : les trois UFR, l'ESIT et la bibliothèque",
        },
        {
          name: "Pôle Sorbonne Quartier Latin",
          location:
            "Paris 5e, rue de la Sorbonne et rue des Irlandais : relations internationales et Maison de la Recherche",
        },
        {
          name: "Campus Condorcet",
          location:
            "Aubervilliers : Institut des hautes études de l'Amérique latine (IHEAL)",
        },
      ],
      formations: [
        "Licence Cinéma et audiovisuel",
        "Licence Langues étrangères appliquées",
        "Licence Études théâtrales",
        "Licence Sciences du langage",
        "Master Traduction professionnelle",
        "Master Interprétation de conférences",
      ],
      studentCount: 15000,
      domains: [
        "Langues et cultures étrangères",
        "Lettres et sciences du langage",
        "Cinéma, audiovisuel et théâtre",
        "Information et communication",
        "Traduction et interprétation",
      ],
      excellenceTitle: "Langues, traduction et études internationales",
      excellenceDescription:
        "L'ESIT forme des traducteurs et des interprètes de conférence, l'IHEAL est consacré à l'Amérique latine. L'offre de langues va de l'arabe au sanskrit, en passant par le basque et le catalan. L'université fait partie de l'alliance européenne YUFE et accueille un quart d'étudiants internationaux.",
      tags: [
        "Langues",
        "Cinéma",
        "Théâtre",
        "Traduction",
        "Lettres",
        "International",
      ],
      campusLocationContext:
        "Située en Île-de-France, à Paris et à Aubervilliers",
    },
  },
  {
    code: "univartois",
    name: "Université d'Artois",
    seoUrl: "/universites/artois",
    siteUrl: "https://www.univ-artois.fr/",
    imageUrl: "/schools/univartois.png",
    imageUrlDark: "/schools/univartois-dark.png",
    intranetUrl: "https://ade.univ-artois.fr/",
    assistant: "ade",
    profile: {
      description:
        "Créée en 1992, l'Université d'Artois est répartie sur cinq villes : Arras, où elle a son siège, Béthune, Douai, Lens et Liévin. Chaque site a ses disciplines, des lettres à Arras au droit à Douai et au sport à Liévin. Elle compte huit UFR, deux IUT, une école d'ingénieurs et quatorze laboratoires.",
      campuses: [
        {
          name: "Arras",
          location:
            "Siège de l'université : lettres, langues, histoire, géographie, économie et gestion",
        },
        {
          name: "Béthune",
          location: "Sciences appliquées, IUT de Béthune et école d'ingénieurs",
        },
        {
          name: "Douai",
          location: "Faculté de droit",
        },
        {
          name: "Lens",
          location: "Faculté des sciences Jean Perrin et IUT de Lens",
        },
        {
          name: "Liévin",
          location: "Faculté des sports (STAPS)",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence STAPS",
        "Licence Histoire",
        "Licence Informatique",
        "BUT Techniques de commercialisation",
        "Master Génie civil",
      ],
      studentCount: 12000,
      domains: [
        "Arts, lettres et langues",
        "Droit, économie, gestion",
        "Sciences humaines et sociales",
        "Sciences et technologies",
        "Sport",
      ],
      excellenceTitle: "Intelligence artificielle à Lens",
      excellenceDescription:
        "Le CRIL, laboratoire commun avec le CNRS (UMR 8188), travaille sur l'intelligence artificielle depuis trente ans. Installé sur deux sites à Lens, il réunit 36 chercheurs et enseignants-chercheurs et participe au projet européen STARWARS sur les réseaux d'eau.",
      tags: [
        "Pluridisciplinaire",
        "Cinq villes",
        "Intelligence artificielle",
        "IUT",
        "École d'ingénieurs",
        "Alliance A2U",
      ],
      campusLocationContext:
        "Située dans les Hauts-de-France, entre Arras, Lens et Béthune",
    },
  },
  {
    code: "univavignon",
    name: "Avignon Université",
    seoUrl: "/universites/avignon",
    siteUrl: "https://univ-avignon.fr/",
    imageUrl: "/schools/univavignon.png",
    imageUrlDark: "/schools/univavignon-dark.png",
    intranetUrl: "https://edt.univ-avignon.fr/",
    assistant: "generic",
    profile: {
      description:
        "Fondée en 1303 par le pape Boniface VIII, supprimée à la Révolution, l'université d'Avignon a rouvert en 1964 et retrouvé son statut d'université en 1984. Elle travaille sur deux axes : agrosciences, environnement et santé d'un côté, culture, patrimoine et sociétés numériques de l'autre. Ses cours se partagent entre un ancien hôpital du centre-ville et la technopole Agroparc.",
      campuses: [
        {
          name: "Campus Hannah Arendt",
          location:
            "Avignon, centre-ville, ancien hôpital Sainte-Marthe : droit, lettres, langues, sciences humaines",
        },
        {
          name: "Campus Jean-Henri Fabre",
          location:
            "Avignon, technopole Agroparc : sciences, informatique (CERI) et IUT",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Histoire",
        "Licence Information-communication",
        "Master Culture et communication",
        "Master Informatique",
        "BUT Packaging, emballage et conditionnement",
      ],
      studentCount: 6200,
      domains: [
        "Arts, lettres, langues",
        "Sciences humaines et sociales",
        "Droit, politique, économie, gestion",
        "Sciences, technologies, santé",
        "Informatique",
      ],
      excellenceTitle: "L'informatique réunie sous un même toit au CERI",
      excellenceDescription:
        "Le Centre d'enseignement et de recherche en informatique rassemble dans un seul bâtiment d'Agroparc toutes les formations du domaine, de la licence au doctorat, et le Laboratoire Informatique d'Avignon (LIA). Les étudiants y côtoient chaque jour les chercheurs qui leur font cours.",
      tags: [
        "Agrosciences",
        "Culture",
        "Patrimoine",
        "Informatique",
        "Fondée en 1303",
        "IUT",
      ],
      campusLocationContext:
        "Située en Provence-Alpes-Côte d'Azur, au cœur du Vaucluse",
    },
  },
  {
    code: "univcotedazur",
    name: "Université Côte d'Azur (Nice)",
    seoUrl: "/universites/cote-d-azur",
    siteUrl: "https://univ-cotedazur.fr/",
    imageUrl: "/schools/univcotedazur.png",
    imageUrlDark: "/schools/univcotedazur-dark.png",
    intranetUrl: "https://edtweb.univ-cotedazur.fr/direct/",
    assistant: "ade",
    profile: {
      description:
        "Créée en janvier 2020, Université Côte d'Azur prend la suite de l'Université Nice Sophia Antipolis. Ses campus vont de Nice à Cannes, en passant par la technopole de Sophia Antipolis, dont le campus SophiaTech est dédié au numérique. Son projet a reçu le label Initiative d'excellence dès 2016. Elle compte aussi une école d'ingénieurs, Polytech, et a cofondé l'alliance européenne Ulysseus.",
      campuses: [
        {
          name: "Campus Valrose",
          location:
            "Nice : siège de l'université, sciences, dans un parc de 10 hectares",
        },
        {
          name: "Campus Carlone",
          location: "Nice : lettres, langues, arts et sciences humaines",
        },
        {
          name: "Campus Trotabas",
          location: "Nice : droit et science politique",
        },
        {
          name: "Campus Saint-Jean d'Angély",
          location: "Nice : économie, gestion, IAE et odontologie",
        },
        {
          name: "Campus Pasteur",
          location: "Nice : médecine",
        },
        {
          name: "Campus Fabron",
          location: "Nice : Institut universitaire de technologie (IUT)",
        },
        {
          name: "Campus George V",
          location: "Nice : formation des enseignants (INSPE)",
        },
        {
          name: "Campus Sciences du sport",
          location: "Nice, plaine du Var : STAPS",
        },
        {
          name: "Campus SophiaTech",
          location: "Biot, Sophia Antipolis : numérique et ingénierie",
        },
        {
          name: "Campus Georges Méliès",
          location: "Cannes : IUT, jeu vidéo et musique à l'image",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Psychologie",
        "Licence Informatique",
        "Licence Économie et gestion",
        "Licence Langues étrangères appliquées",
        "Master Sciences cognitives",
      ],
      studentCount: 31000,
      domains: [
        "Droit et science politique",
        "Économie et management",
        "Lettres, langues, arts",
        "Sciences et ingénierie",
        "Santé",
      ],
      excellenceTitle: "Intelligence artificielle : l'institut 3IA Côte d'Azur",
      excellenceDescription:
        "Créé en 2019 à Sophia Antipolis, le 3IA Côte d'Azur est l'un des quatre premiers instituts français d'intelligence artificielle. Il a reçu le label IA Cluster en 2024, avec 20 millions d'euros de France 2030. L'université le coordonne, avec notamment le CNRS, Inria et l'Inserm.",
      tags: [
        "IdEx",
        "IA",
        "Sophia Antipolis",
        "Polytech",
        "Alliance Ulysseus",
        "IUT",
      ],
      campusLocationContext:
        "Située en Provence-Alpes-Côte d'Azur, de Nice à Cannes",
    },
  },
  {
    code: "univevry",
    name: "Université Évry Paris-Saclay",
    seoUrl: "/universites/evry-paris-saclay",
    siteUrl: "https://www.univ-evry.fr/accueil.html",
    imageUrl: "/schools/univevry.png",
    imageUrlDark: "/schools/univevry-dark.png",
    intranetUrl: "https://edt.univ-evry.fr/",
    assistant: "hplanning",
    profile: {
      description:
        "Université publique créée en 1991 dans le centre d'Évry-Courcouronnes, au sud de Paris, membre associé de l'Université Paris-Saclay. Elle va du droit à la musicologie et au sport, avec un IUT présent aussi à Brétigny-sur-Orge et à Juvisy-sur-Orge. Sa recherche en génétique est liée au Genopole d'Évry, dont elle est membre fondateur.",
      campuses: [
        {
          name: "Campus d'Évry-Courcouronnes",
          location:
            "Évry-Courcouronnes, centre-ville, boulevard François Mitterrand : campus principal, près de la gare",
        },
        {
          name: "IUT à Évry-Courcouronnes",
          location: "Évry-Courcouronnes, cours Monseigneur Roméro",
        },
        {
          name: "IUT à Brétigny",
          location: "Brétigny-sur-Orge, château La Fontaine",
        },
        {
          name: "IUT à Juvisy",
          location: "Juvisy-sur-Orge, rue Piver, dans le parc de la mairie",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence STAPS",
        "Licence Musicologie",
        "BUT Génie mécanique et productique",
        "Master MIAGE",
        "Master Bio-informatique",
      ],
      studentCount: 10000,
      domains: [
        "Droit, économie, gestion",
        "Sciences, technologies, santé",
        "Sciences humaines et sociales",
        "Arts, lettres, langues",
      ],
      excellenceTitle: "Génomique et thérapie génique",
      excellenceDescription:
        "L'université est membre fondateur du Genopole d'Évry. Ses laboratoires étudient la génomique métabolique (UMR 8030), les cellules souches (I-STEM) et la thérapie génique des maladies rares (INTEGRARE, avec l'Inserm et Généthon).",
      tags: [
        "Génomique",
        "Droit",
        "Sport",
        "Musicologie",
        "Apprentissage",
        "IUT",
      ],
      campusLocationContext:
        "Située en Île-de-France, à Évry-Courcouronnes, au sud de Paris",
    },
  },
  {
    code: "univlarochelle",
    name: "La Rochelle Université",
    seoUrl: "/universites/la-rochelle",
    siteUrl: "https://www.univ-larochelle.fr/",
    imageUrl: "/schools/univlarochelle.png",
    imageUrlDark: null,
    intranetUrl: "https://ent.univ-lr.fr/",
    assistant: "generic",
    profile: {
      description:
        "Créée par décret le 20 janvier 1993 dans le cadre du plan Universités 2000, La Rochelle Université est pluridisciplinaire, du droit aux biotechnologies, et comprend un IUT né dès 1968. Sa recherche est tournée vers un thème précis : le littoral urbain durable et intelligent. Depuis 2019, elle pilote l'université européenne EU-CONEXUS.",
      campuses: [
        {
          name: "Site Sciences et Technologies",
          location:
            "La Rochelle : licences et masters de sciences, de génie civil et d'informatique",
        },
        {
          name: "Site Droit, Science Politique et IAE",
          location: "La Rochelle : droit, science politique et gestion",
        },
        {
          name: "Site Lettres, Langues, Arts et Sciences Humaines",
          location: "La Rochelle : langues, lettres, histoire et géographie",
        },
        {
          name: "IUT de La Rochelle",
          location:
            "La Rochelle : cinq bachelors universitaires de technologie",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Sciences de la vie",
        "Licence LEA anglais-coréen",
        "Master Génie civil",
        "Master Biotechnologies",
        "Master Sciences pour l'environnement",
      ],
      studentCount: 7500,
      domains: [
        "Droit, économie et gestion",
        "Sciences, technologies et santé",
        "Langues et lettres",
        "Sciences humaines et sociales",
        "Environnement et littoral",
      ],
      excellenceTitle: "Littoral urbain durable et intelligent",
      excellenceDescription:
        "L'Institut LUDI relie laboratoires et départements autour de l'érosion des côtes, de la biodiversité, du bâti durable et du numérique. L'université coordonne aussi, depuis 2019, l'alliance EU-CONEXUS, qui réunit 9 universités européennes sur ce thème.",
      tags: [
        "Littoral",
        "EU-CONEXUS",
        "Environnement",
        "Langues d'Asie",
        "Alternance",
        "IUT",
      ],
      campusLocationContext:
        "Située en Nouvelle-Aquitaine, sur le littoral atlantique",
    },
  },
  {
    code: "univlemans",
    name: "Le Mans Université",
    seoUrl: "/universites/le-mans",
    siteUrl: "https://www.univ-lemans.fr/fr/index.html",
    imageUrl: "/schools/univlemans.png",
    imageUrlDark: "/schools/univlemans-dark.png",
    intranetUrl: "https://planning.univ-lemans.fr/direct/",
    assistant: "ade",
    profile: {
      description:
        "Implantée au Mans et à Laval, Le Mans Université est issue de cours délocalisés de l'université de Caen en 1944. Créée officiellement en 1977 sous le nom d'Université du Maine, elle a pris son nom actuel en 2017. Elle réunit trois facultés, deux IUT et une école d'ingénieurs, l'ENSIM, avec une spécialité présente de la licence au doctorat : l'acoustique.",
      campuses: [
        {
          name: "Campus du Mans",
          location:
            "Le Mans (Sarthe) : trois facultés, IUT du Mans, école d'ingénieurs ENSIM et bibliothèque",
        },
        {
          name: "Campus de Laval",
          location:
            "Laval (Mayenne) : Faculté de Droit, IUT de Laval, bibliothèque et restaurant universitaire",
        },
      ],
      formations: [
        "Licence Acoustique",
        "Licence Droit",
        "Licence Sciences de la Terre",
        "Master Chimie",
        "Master Gestion des territoires et développement local",
        "Diplôme d'ingénieur Acoustique et instrumentation",
      ],
      studentCount: 11500,
      domains: [
        "Droit, économie, gestion",
        "Lettres, langues, sciences humaines",
        "Sciences et techniques",
        "Ingénierie",
        "Informatique",
      ],
      excellenceTitle: "Acoustique, de la licence au doctorat",
      excellenceDescription:
        "Le LAUM, laboratoire commun avec le CNRS (UMR 6613), réunit environ 160 personnes autour du son, des vibrations et des ultrasons. L'Institut d'Acoustique Graduate School, école universitaire de recherche, y associe l'ENSIM et la Faculté des Sciences et Techniques.",
      tags: [
        "Acoustique",
        "Deux campus",
        "Assurance",
        "École d'ingénieurs",
        "Alliance COLOURS",
        "IUT",
      ],
      campusLocationContext:
        "Située en Pays de la Loire, entre Le Mans et Laval",
    },
  },
  {
    code: "univlittoral",
    name: "Université du Littoral Côte d'Opale (ULCO)",
    seoUrl: "/universites/littoral-cote-d-opale",
    siteUrl: "https://www.univ-littoral.fr/",
    imageUrl: "/schools/univlittoral.png",
    imageUrlDark: null,
    intranetUrl: "https://edt.univ-littoral.fr/",
    assistant: "ade",
    profile: {
      description:
        "Fondée en 1991, l'Université du Littoral Côte d'Opale (ULCO) enseigne dans quatre villes : Dunkerque, Calais, Boulogne-sur-Mer et Saint-Omer. Elle réunit des licences et masters, un IUT, une école d'ingénieurs (EILCO) et une école de commerce (ISCID-CO). La mer et la pêche occupent une large place dans sa recherche.",
      campuses: [
        {
          name: "Dunkerque",
          location:
            "Site de la Citadelle : gestion, commerce, lettres, langues et sciences",
        },
        {
          name: "Boulogne-sur-Mer",
          location:
            "Centre universitaire Saint-Louis et site de Capécure : droit, langues, sciences de la mer",
        },
        {
          name: "Calais",
          location: "Site de la Mi-Voix : sciences, informatique et STAPS",
        },
        {
          name: "Saint-Omer",
          location: "À Longuenesse : IUT, école d'ingénieurs EILCO et ISCID-CO",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Informatique",
        "Licence STAPS",
        "Licence Sciences de la vie",
        "BUT Techniques de commercialisation",
        "Master Sciences de la mer",
      ],
      studentCount: 8700,
      domains: [
        "Arts, lettres et langues",
        "Droit, économie, gestion",
        "Sciences humaines et sociales",
        "Sciences et technologies",
        "STAPS et santé",
      ],
      excellenceTitle: "Sciences de la mer et de la pêche",
      excellenceDescription:
        "L'école universitaire de recherche IFSEA forme en master et doctorat aux sciences marines, à la pêche et aux produits de la mer. Retenue par l'État le 30 novembre 2021, elle reçoit 8,1 millions d'euros sur dix ans, avec le CNRS, l'Ifremer et l'Anses comme partenaires.",
      tags: [
        "Pluridisciplinaire",
        "Sciences marines",
        "Quatre villes",
        "École d'ingénieurs",
        "IUT",
        "Alternance",
      ],
      campusLocationContext:
        "Située sur la côte des Hauts-de-France, de Dunkerque à Boulogne-sur-Mer",
    },
  },
  {
    code: "univmontpellier3",
    name: "Université de Montpellier Paul-Valéry (Montpellier 3)",
    seoUrl: "/universites/montpellier-paul-valery",
    siteUrl: "https://www.umpv.fr/fr",
    imageUrl: "/schools/univmontpellier3.png",
    imageUrlDark: "/schools/univmontpellier3-dark.png",
    intranetUrl: "https://monupv.umpv.fr/",
    assistant: "ade",
    profile: {
      description:
        "Cette université de lettres, langues, arts et sciences humaines est installée à Montpellier et, depuis 1996, à Béziers. Appelée Montpellier 3 par ses étudiants, elle porte son nom actuel depuis le 1er janvier 2025, date où elle s'est associée à l'école d'architecture de Montpellier. Elle propose 23 mentions de licence et 50 de master, de la psychologie au cinéma, et accueille près de 20 % d'étudiants internationaux.",
      campuses: [
        {
          name: "Route de Mende",
          location:
            "Montpellier : siège de l'université, campus de 10,5 hectares",
        },
        {
          name: "Site Saint-Charles",
          location:
            "Montpellier, centre-ville : recherche, masters et doctorats, dans des bâtiments classés",
        },
        {
          name: "Site Boutonnet",
          location: "Montpellier : une partie des cours depuis la rentrée 2021",
        },
        {
          name: "Site Saint-Louis",
          location:
            "Montpellier, centre-ville : diplôme universitaire de musicothérapie",
        },
        {
          name: "Centre Du Guesclin",
          location: "Béziers : antenne biterroise de l'université depuis 1996",
        },
      ],
      formations: [
        "Licence Psychologie",
        "Licence Cinéma et audiovisuel",
        "Licence Histoire de l'art et archéologie",
        "Licence Information-communication",
        "Master Sciences du langage",
        "Master Géomatique",
      ],
      studentCount: 21800,
      domains: [
        "Arts, lettres, langues",
        "Psychologie",
        "Histoire, géographie, patrimoine",
        "Information et communication",
        "Économie, gestion, société",
      ],
      excellenceTitle:
        "Arts et patrimoine : un théâtre, un musée et un fonds sur le cirque",
      excellenceDescription:
        "Le Théâtre La Vignette est une scène conventionnée d'intérêt national. S'y ajoutent un musée des Moulages et un fonds sur les arts du cirque, labellisé CollEx de 2018 à 2025. Le campus Route de Mende porte le label Architecture contemporaine remarquable.",
      tags: [
        "Sciences humaines",
        "Cinéma",
        "Théâtre",
        "Psychologie",
        "Langues",
        "Béziers",
      ],
      campusLocationContext: "Située en Occitanie, à Montpellier et à Béziers",
    },
  },
  {
    code: "univparis13",
    name: "Université Sorbonne Paris Nord (Paris 13)",
    seoUrl: "/universites/sorbonne-paris-nord",
    siteUrl: "https://www.univ-spn.fr/",
    imageUrl: "/schools/univparis13.png",
    imageUrlDark: "/schools/univparis13-dark.png",
    intranetUrl: "https://ent.univ-spn.fr/",
    assistant: "hplanning",
    profile: {
      description:
        "Créée en 1970 sous le nom de Paris 13, cette université publique du nord de Paris porte son nom actuel depuis 2020. Elle enseigne le droit, l'économie, les lettres, les sciences, le sport et la santé, de la médecine aux BUT de ses IUT. Son campus principal est à Villetaneuse, d'autres sites sont à Bobigny, Saint-Denis et Argenteuil.",
      campuses: [
        {
          name: "Campus de Villetaneuse",
          location:
            "Villetaneuse, avenue Jean-Baptiste Clément : campus principal",
        },
        {
          name: "Campus de Bobigny",
          location:
            "Bobigny : UFR santé, médecine et biologie (SMBH), et IUT au 1 rue de Chablis",
        },
        {
          name: "Campus de Saint-Denis",
          location: "Saint-Denis, place du 8 mai 1945 : IUT",
        },
        {
          name: "La Plaine Saint-Denis",
          location:
            "Saint-Denis, rue de la Croix Faron et Maison des sciences de l'homme Paris Nord",
        },
        {
          name: "Campus d'Argenteuil",
          location: "Argenteuil, rue Alfred Labrière",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence STAPS",
        "BUT Carrières juridiques",
        "BUT Science des données",
        "Master Nutrition et sciences des aliments",
        "Diplôme d'ingénieur Télécommunications et réseaux",
      ],
      studentCount: 23000,
      domains: [
        "Droit, économie, gestion",
        "Sciences, technologies, santé",
        "Arts, lettres, langues",
        "Sciences humaines et sociales",
        "Culture et communication",
      ],
      excellenceTitle: "Nutrition et santé publique",
      excellenceDescription:
        "À Bobigny, l'équipe EREN (Inserm, Inrae, Cnam et université) étudie les liens entre alimentation et santé. En 2020, elle a publié dans le British Medical Journal une étude européenne sur le score qui sert de base au Nutri-Score. L'université propose un master de nutrition.",
      tags: ["Santé", "Droit", "BUT", "Sport", "Ingénieur", "Campus Condorcet"],
      campusLocationContext: "Située en Île-de-France, au nord de Paris",
    },
  },
  {
    code: "univperpignan",
    name: "Université Perpignan Via Domitia (UPVD)",
    seoUrl: "/universites/perpignan-via-domitia",
    siteUrl: "https://www.univ-perp.fr/",
    imageUrl: "/schools/univperpignan.png",
    imageUrlDark: "/schools/univperpignan-dark.png",
    intranetUrl: "https://edt.univ-perp.fr/",
    assistant: "ade",
    profile: {
      description:
        "Fondée en 1350 par le roi d'Aragon Pierre le Cérémonieux, supprimée en 1793, l'université de Perpignan a retrouvé un enseignement supérieur en 1957. Pluridisciplinaire, elle est présente à Perpignan, Narbonne, Carcassonne et Font-Romeu. Elle se distingue par l'énergie solaire, avec sa propre école d'ingénieurs, Sup'EnR, et par ses formations en catalan.",
      campuses: [
        {
          name: "Campus du Moulin-à-Vent",
          location: "Perpignan : site principal, lettres, sciences, IAE et IUT",
        },
        {
          name: "Campus Mailly",
          location:
            "Perpignan, centre-ville : droit et sciences économiques depuis 2022",
        },
        {
          name: "Campus Tecnosud",
          location:
            "Perpignan : école d'ingénieurs Sup'EnR et laboratoire PROMES",
        },
        {
          name: "Antenne de Narbonne",
          location:
            "Narbonne : droit, urbanisme, IUT (carrières juridiques, génie chimique)",
        },
        {
          name: "Antenne de Carcassonne",
          location:
            "Carcassonne : IUT, science des données et commercialisation",
        },
        {
          name: "Antenne de Font-Romeu",
          location: "Font-Romeu, dans les Pyrénées : STAPS et four solaire",
        },
        {
          name: "Antenne de Tautavel",
          location: "Tautavel : laboratoire de préhistoire HNHP",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence STAPS",
        "Licence Musicologie",
        "Master Énergie solaire",
        "Master Sciences de la mer",
        "BUT Science des données",
      ],
      studentCount: 8200,
      domains: [
        "Droit, économie, gestion",
        "Sciences, technologies, santé",
        "Sciences humaines et sociales",
        "Arts, lettres, langues",
        "Sport (STAPS)",
      ],
      excellenceTitle: "Énergie solaire, du master au diplôme d'ingénieur",
      excellenceDescription:
        "L'école Sup'EnR forme des ingénieurs en énergies renouvelables à côté du laboratoire PROMES du CNRS, consacré aux procédés, aux matériaux et à l'énergie solaire. Le master Énergie solaire s'appuie sur le même laboratoire et sur ses installations d'Odeillo, à Font-Romeu.",
      tags: [
        "Énergie solaire",
        "Catalan",
        "STAPS",
        "Préhistoire",
        "École d'ingénieurs",
        "IUT",
      ],
      campusLocationContext:
        "Située en Occitanie, entre Méditerranée et Pyrénées catalanes",
    },
  },
  {
    code: "univpicardie",
    name: "Université de Picardie Jules Verne (UPJV)",
    seoUrl: "/universites/picardie-jules-verne",
    siteUrl: "https://www.u-picardie.fr/",
    imageUrl: "/schools/univpicardie.png",
    imageUrlDark: "/schools/univpicardie-dark.png",
    intranetUrl: "https://extra.u-picardie.fr/celcat-feed/",
    assistant: "generic",
    profile: {
      description:
        "Créée en 1969, l'Université de Picardie Jules Verne (UPJV) a son siège à Amiens et des sites dans cinq autres villes de l'Aisne et de l'Oise. Elle couvre tous les grands domaines, de la médecine au droit et aux arts, avec des IUT et une école publique d'ingénieurs, l'EiJV, ouverte en 2023.",
      campuses: [
        {
          name: "Campus Citadelle",
          location: "Amiens, sciences humaines et sociales",
        },
        {
          name: "Campus Cathédrale",
          location: "Amiens, droit et économie",
        },
        {
          name: "Campus Saint-Leu",
          location: "Amiens, sciences",
        },
        {
          name: "Campus Thil et Saint-Charles",
          location: "Amiens, médecine, pharmacie et autres formations de santé",
        },
        {
          name: "Campus Teinturerie",
          location: "Amiens, arts",
        },
        {
          name: "Campus Sud",
          location: "Amiens, STAPS",
        },
        {
          name: "Beauvais",
          location: "Antenne universitaire et IUT",
        },
        {
          name: "Creil",
          location: "IUT de l'Oise",
        },
        {
          name: "Saint-Quentin",
          location: "IUT, INSSET et école d'ingénieurs EiJV",
        },
        {
          name: "Laon et Cuffies",
          location:
            "IUT de l'Aisne à Laon, STAPS et IUT à Cuffies, près de Soissons",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Psychologie",
        "Licence Informatique",
        "Licence STAPS",
        "Master Chimie",
        "Diplôme d'ingénieur Cybersécurité",
      ],
      studentCount: 28000,
      domains: [
        "Santé",
        "Droit, économie, gestion",
        "Sciences et technologies",
        "Sciences humaines et sociales",
        "Arts, lettres et langues",
      ],
      excellenceTitle: "Batteries et stockage de l'énergie",
      excellenceDescription:
        "Le LRCS, laboratoire commun avec le CNRS (UMR 7314), étudie les matériaux des batteries à Amiens. Il a contribué à créer le réseau européen Alistore en 2004 et le réseau français RS2E en 2012. Il occupe depuis 2017 le Hub de l'énergie, avec un atelier de prototypes.",
      tags: [
        "Pluridisciplinaire",
        "Santé",
        "Batteries",
        "IUT",
        "École d'ingénieurs",
        "Six villes",
      ],
      campusLocationContext:
        "Située dans les Hauts-de-France, à Amiens et dans cinq autres villes picardes",
    },
  },
  {
    code: "univreims",
    name: "Université de Reims Champagne-Ardenne (URCA)",
    seoUrl: "/universites/reims-champagne-ardenne",
    siteUrl: "https://www.univ-reims.fr/",
    imageUrl: "/schools/univreims.png",
    imageUrlDark: "/schools/univreims-dark.png",
    intranetUrl: "https://ent.univ-reims.fr/agenda",
    assistant: "generic",
    profile: {
      description:
        "Héritière d'une université fondée en 1548 et recréée en 1967, l'Université de Reims Champagne-Ardenne (URCA) enseigne le droit, les lettres, les sciences, la santé et le sport. Ses sites vont de Reims à Troyes, Charleville-Mézières, Châlons-en-Champagne et Chaumont. La vigne et le vin de Champagne y ont leur propre institut.",
      campuses: [
        {
          name: "Campus Croix-Rouge",
          location: "Reims, droit, lettres, économie, gestion et STAPS",
        },
        {
          name: "Campus Moulin de la Housse",
          location: "Reims, sciences et écoles d'ingénieurs",
        },
        {
          name: "Campus Santé",
          location: "Reims, médecine, pharmacie et odontologie",
        },
        {
          name: "Campus des Comtes de Champagne",
          location: "Troyes, droit, gestion et lettres",
        },
        {
          name: "IUT de Troyes",
          location: "Troyes, BUT",
        },
        {
          name: "Charleville-Mézières",
          location: "École d'ingénieurs EiSINe, IUT et Inspé",
        },
        {
          name: "Châlons-en-Champagne",
          location: "IUT et Inspé",
        },
        {
          name: "Chaumont",
          location: "Inspé, formation des enseignants",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Psychologie",
        "Licence Économie",
        "Licence STAPS",
        "BUT Informatique",
        "Master Sciences de la vigne et du vin",
      ],
      studentCount: 25000,
      domains: [
        "Santé",
        "Droit, économie, gestion",
        "Lettres et sciences humaines",
        "Sciences et ingénierie",
        "STAPS",
      ],
      excellenceTitle: "Vigne et vin de Champagne, calcul haute performance",
      excellenceDescription:
        "L'institut Georges Chappaz réunit les formations et la recherche sur la vigne et le vin de Champagne, dont une licence avec parcours Œnologie et un master Sciences de la vigne et du vin. Le centre de calcul ROMEO met un supercalculateur au service des chercheurs et des étudiants depuis 2002.",
      tags: [
        "Pluridisciplinaire",
        "Santé",
        "Vigne et vin",
        "Calcul intensif",
        "Écoles d'ingénieurs",
        "IUT",
      ],
      campusLocationContext:
        "Située dans le Grand Est, de Reims à Troyes et Charleville-Mézières",
    },
  },
  {
    code: "univreunion",
    name: "Université de La Réunion",
    seoUrl: "/universites/la-reunion",
    siteUrl: "https://www.univ-reunion.fr/",
    imageUrl: "/schools/univreunion.png",
    imageUrlDark: "/schools/univreunion-dark.png",
    intranetUrl: "https://emploidutemps.univ-reunion.fr/",
    assistant: "ade",
    profile: {
      description:
        "Seule université de l'île, l'Université de La Réunion a succédé en 1982 à un centre universitaire ouvert en 1970. Elle enseigne le droit, l'économie, les lettres, les sciences, le sport et la santé, sur des sites répartis entre Saint-Denis au nord, Le Tampon et Saint-Pierre au sud. Sa position en milieu tropical nourrit ses recherches sur les cyclones, la biodiversité et les maladies infectieuses.",
      campuses: [
        {
          name: "Campus du Moufia",
          location:
            "Saint-Denis : droit et économie, sciences, lettres, administration centrale",
        },
        {
          name: "Campus du Tampon",
          location:
            "Le Tampon : STAPS, sciences de l'environnement, droit et santé",
        },
        {
          name: "Campus de Terre-Sainte",
          location:
            "Saint-Pierre : Institut universitaire de technologie (IUT)",
        },
        {
          name: "Site de la Victoire",
          location:
            "Saint-Denis : Institut d'administration des entreprises (IAE)",
        },
        {
          name: "Site de Bellepierre",
          location: "Saint-Denis : formation des enseignants (INSPE)",
        },
        {
          name: "Parc Technologique Universitaire",
          location: "Saint-Denis, au nord de l'île",
        },
        {
          name: "Site du Maïdo",
          location:
            "Ouest de l'île : observatoire de l'atmosphère, en altitude",
        },
      ],
      formations: [
        "Licence Droit",
        "Licence Informatique",
        "Licence Sciences de la Terre",
        "Master Risques et environnement",
        "Master Énergie",
        "BUT Carrières sociales",
      ],
      studentCount: 17000,
      domains: [
        "Droit, économie, gestion",
        "Lettres et sciences humaines",
        "Sciences et technologies",
        "Santé",
        "Sport et environnement",
      ],
      excellenceTitle: "Atmosphère et cyclones, avec l'observatoire du Maïdo",
      excellenceDescription:
        "Inauguré en octobre 2012 vers 2 200 m d'altitude, l'observatoire du Maïdo mesure l'atmosphère de l'hémisphère Sud, où les relevés sont rares. Le Laboratoire de l'Atmosphère et des Cyclones (LACy) s'appuie sur ces mesures par lidar, commencées sur l'île dans les années 1990.",
      tags: [
        "Océan Indien",
        "Cyclones",
        "Biodiversité",
        "Milieu tropical",
        "Santé",
        "IUT",
      ],
      campusLocationContext:
        "Située à La Réunion, dans l'océan Indien, de Saint-Denis à Saint-Pierre",
    },
  },
]
