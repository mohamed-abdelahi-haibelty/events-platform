/** Demo participants: common Mauritanian names, combined deterministically. */
export const FIRST_NAMES = [
  "Mohamed",
  "Ahmed",
  "Sidi",
  "Cheikh",
  "Brahim",
  "Mamadou",
  "Oumar",
  "Abdallahi",
  "Moussa",
  "Yahya",
  "Isselmou",
  "Ely",
  "Hamadi",
  "Samba",
  "Demba",
  "Babacar",
  "Mariem",
  "Fatimetou",
  "Aïcha",
  "Khadijetou",
  "Zeinabou",
  "Mounina",
  "Vatimetou",
  "Coumba",
  "Aminata",
  "Salka",
  "Lalla",
  "Toutou",
  "Hawa",
  "Mahjouba",
  "Nana",
  "Selma",
] as const;

export const LAST_NAMES = [
  "Ould Ahmed",
  "Mint Mohamed",
  "Ba",
  "Sow",
  "Diallo",
  "Ould Cheikh",
  "Mint Salem",
  "Kane",
  "Sy",
  "Ould Brahim",
  "Mint Sidi",
  "Ndiaye",
  "Camara",
  "Ould Ely",
  "Mint Ahmedou",
  "Lemrabott",
  "Ould Babah",
  "Mint Abdallahi",
  "Fall",
  "Ould Mahmoud",
] as const;

/** Filler events that make the catalogue feel full: one theme, many cities and dates. */
export type FillerTemplate = {
  cover: string;
  domain: string;
  type: string;
  fr: string;
  ar: string;
  frSummary: string;
  arSummary: string;
};

export const FILLER_TEMPLATES: readonly FillerTemplate[] = [
  {
    cover: "drums-workshop",
    domain: "culture-arts",
    type: "atelier-formation",
    fr: "Atelier de percussions",
    ar: "ورشة الإيقاع",
    frSummary: "Deux heures pour découvrir le djembé et les rythmes du Sahel.",
    arSummary: "ساعتان لاكتشاف الجمبي وإيقاعات الساحل.",
  },
  {
    cover: "cinema-festival",
    domain: "culture-arts",
    type: "seminaire",
    fr: "Projection-débat",
    ar: "عرض ونقاش سينمائي",
    frSummary: "Un film africain récent suivi d’un débat avec le public.",
    arSummary: "فيلم إفريقي حديث يليه نقاش مع الجمهور.",
  },
  {
    cover: "food-grill",
    domain: "tourisme-hotellerie",
    type: "festival",
    fr: "Soirée méchoui",
    ar: "سهرة المشوي",
    frSummary: "Grillades, thé et musique en plein air.",
    arSummary: "مشويات وشاي وموسيقى في الهواء الطلق.",
  },
  {
    cover: "solar-field",
    domain: "energie-mines",
    type: "seminaire",
    fr: "Séminaire énergie solaire",
    ar: "ندوة الطاقة الشمسية",
    frSummary: "Installer et entretenir des panneaux solaires chez soi.",
    arSummary: "تركيب الألواح الشمسية وصيانتها في المنزل.",
  },
  {
    cover: "football-kids",
    domain: "sport",
    type: "concours-hackathon",
    fr: "Tournoi de football junior",
    ar: "دوري كرة القدم للناشئين",
    frSummary: "Les jeunes talents du quartier sur le terrain.",
    arSummary: "مواهب الحي الشابة على أرض الملعب.",
  },
  {
    cover: "web-workshop",
    domain: "technologie-numerique",
    type: "atelier-formation",
    fr: "Initiation à la programmation",
    ar: "مدخل إلى البرمجة",
    frSummary: "Écrire ses premières lignes de code en une matinée.",
    arSummary: "كتابة أول أسطر برمجية في صباح واحد.",
  },
  {
    cover: "health-days",
    domain: "sante",
    type: "seminaire",
    fr: "Causerie santé",
    ar: "لقاء توعوي صحي",
    frSummary: "Prévention et bons réflexes avec un médecin.",
    arSummary: "الوقاية والعادات الصحية مع طبيب.",
  },
  {
    cover: "reading-club",
    domain: "education-formation",
    type: "atelier-formation",
    fr: "Club de lecture",
    ar: "نادي القراءة",
    frSummary: "On lit, on partage, on débat autour d’un thé.",
    arSummary: "نقرأ ونتشارك ونتناقش حول كأس شاي.",
  },
];

/** City names shown in filler titles. */
export const CITY_NAMES: Record<string, { fr: string; ar: string }> = {
  nouakchott: { fr: "Nouakchott", ar: "نواكشوط" },
  nouadhibou: { fr: "Nouadhibou", ar: "نواذيبو" },
  kiffa: { fr: "Kiffa", ar: "كيفة" },
  kaedi: { fr: "Kaédi", ar: "كيهيدي" },
  rosso: { fr: "Rosso", ar: "روصو" },
  zouerate: { fr: "Zouérate", ar: "ازويرات" },
  atar: { fr: "Atar", ar: "أطار" },
  nema: { fr: "Néma", ar: "النعمة" },
  aleg: { fr: "Aleg", ar: "ألاك" },
  selibaby: { fr: "Sélibaby", ar: "سيلبابي" },
  tidjikja: { fr: "Tidjikja", ar: "تجكجة" },
  akjoujt: { fr: "Akjoujt", ar: "أكجوجت" },
  aioun: { fr: "Aïoun", ar: "العيون" },
};
