/**
 * Showcase organizers for the staging environment. Fictional: any resemblance to a real
 * organization is a coincidence. `owner: "organizer"` is the tester's organizer account;
 * the others belong to demo accounts that never receive email.
 */
export type ShowcaseOrganizer = {
  key: string;
  name: string;
  type: "company" | "association" | "public_body" | "school";
  city: string;
  description: string;
  contactName: string;
  contactPhone: string;
  websiteUrl: string | null;
  status: "approved" | "pending";
  owner: "organizer" | "demo";
};

export const SHOWCASE_ORGANIZERS: readonly ShowcaseOrganizer[] = [
  {
    key: "sahel-culture",
    name: "Sahel Culture",
    type: "association",
    city: "nouakchott",
    description:
      "Association culturelle qui fait vivre la musique, le cinéma et le patrimoine mauritaniens : festivals, ciné-clubs et ateliers ouverts à tous.",
    contactName: "Mariem Ahmed",
    contactPhone: "+22236112233",
    websiteUrl: null,
    status: "approved",
    owner: "organizer",
  },
  {
    key: "nouakchott-tech-hub",
    name: "Nouakchott Tech Hub",
    type: "company",
    city: "nouakchott",
    description:
      "Espace d’innovation pour développeurs, designers et entrepreneurs : hackathons, formations et rencontres autour du numérique.",
    contactName: "Sidi Mohamed Cheikh",
    contactPhone: "+22246223344",
    websiteUrl: null,
    status: "approved",
    owner: "demo",
  },
  {
    key: "coureurs-mauritanie",
    name: "Fédération des coureurs de Mauritanie",
    type: "association",
    city: "nouakchott",
    description:
      "Courses sur route, semi-marathons et courses solidaires dans tout le pays, pour les athlètes comme pour les familles.",
    contactName: "Brahim Ould Ely",
    contactPhone: "+22222334455",
    websiteUrl: null,
    status: "approved",
    owner: "demo",
  },
  {
    key: "reseau-sante-plus",
    name: "Réseau Santé Plus",
    type: "company",
    city: "nouakchott",
    description:
      "Réseau de cliniques qui organise des journées médicales, des campagnes de dépistage gratuites et des formations pour les soignants.",
    contactName: "Dr Aïcha Diallo",
    contactPhone: "+22236445566",
    websiteUrl: null,
    status: "approved",
    owner: "demo",
  },
  {
    key: "chambre-agricole-trarza",
    name: "Chambre agricole du Trarza",
    type: "public_body",
    city: "rosso",
    description:
      "Accompagne les agriculteurs de la vallée du fleuve : salons, démonstrations de matériel et journées techniques sur le riz et le maraîchage.",
    contactName: "Mamadou Sow",
    contactPhone: "+22246556677",
    websiteUrl: null,
    status: "approved",
    owner: "demo",
  },
  {
    key: "nouadhibou-economie-bleue",
    name: "Pôle économie bleue de Nouadhibou",
    type: "public_body",
    city: "nouadhibou",
    description:
      "Rassemble pêcheurs, chercheurs et investisseurs autour de la mer : festival de la pêche, forums et visites du port.",
    contactName: "Fatimetou Mint Salem",
    contactPhone: "+22222667788",
    websiteUrl: null,
    status: "approved",
    owner: "demo",
  },
  {
    key: "universite-bde",
    name: "Bureau des étudiants de l’Université de Nouakchott",
    type: "school",
    city: "nouakchott",
    description:
      "Les étudiants organisent la vie du campus : cérémonies, salons de l’emploi, salon du livre et clubs de lecture.",
    contactName: "Oumar Ba",
    contactPhone: "+22236778899",
    websiteUrl: null,
    status: "approved",
    owner: "demo",
  },
  {
    key: "jeunesse-verte",
    name: "Association Jeunesse Verte",
    type: "association",
    city: "kiffa",
    description:
      "Jeunes bénévoles engagés pour le reboisement et la propreté des quartiers. Demande en attente de vérification.",
    contactName: "Khadijetou Mint Ahmedou",
    contactPhone: "+22246889900",
    websiteUrl: null,
    status: "pending",
    owner: "demo",
  },
  {
    key: "studio-atar",
    name: "Studio Créatif d’Atar",
    type: "company",
    city: "atar",
    description:
      "Studio de photographie et de vidéo qui veut organiser des ateliers et des sorties photo dans l’Adrar. Demande en attente.",
    contactName: "Ahmed Salem Lemrabott",
    contactPhone: "+22222990011",
    websiteUrl: null,
    status: "pending",
    owner: "demo",
  },
];
