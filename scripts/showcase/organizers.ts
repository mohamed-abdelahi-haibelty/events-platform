/**
 * Showcase organizers for the staging environment. Fictional: any resemblance to a real
 * organization is a coincidence. `tester: n` belongs to the organizer account of tester
 * group n (when that group is given); the others belong to demo accounts that never
 * receive email.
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
  /** Tester group (0 = first) whose organizer account owns it; demo-owned when absent. */
  tester?: number;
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
    tester: 0,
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
    tester: 1,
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
  },
  {
    key: "rire-club",
    name: "Le Rire Club",
    type: "company",
    city: "nouakchott",
    description:
      "Le club de comédie de la ville : stand-up, scènes ouvertes, improvisation et soirées quiz tous les week-ends.",
    contactName: "Yacoub Diallo",
    contactPhone: "+22236445566",
    websiteUrl: null,
    status: "approved",
  },
  {
    key: "street-food-fest",
    name: "Street Food Fest",
    type: "company",
    city: "nouakchott",
    description:
      "Le collectif des food trucks et des chefs de rue : festivals gourmands, marchés de nuit et concours du meilleur burger.",
    contactName: "Mamadou Sow",
    contactPhone: "+22246556677",
    websiteUrl: null,
    status: "approved",
    tester: 3,
  },
  {
    key: "ocean-vibes",
    name: "Ocean Vibes",
    type: "association",
    city: "nouadhibou",
    description:
      "Sports de glisse et soirées sur la plage : festival de kitesurf, sunsets DJ et journées surf pour débutants.",
    contactName: "Fatimetou Mint Salem",
    contactPhone: "+22222667788",
    websiteUrl: null,
    status: "approved",
  },
  {
    key: "campus-live",
    name: "Campus Live",
    type: "school",
    city: "nouakchott",
    description:
      "Le bureau des étudiants qui fait vibrer le campus : gala, karaoké, tournois de basket, convention BD et soirées poésie.",
    contactName: "Oumar Ba",
    contactPhone: "+22236778899",
    websiteUrl: null,
    status: "approved",
    tester: 2,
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
  },
];
