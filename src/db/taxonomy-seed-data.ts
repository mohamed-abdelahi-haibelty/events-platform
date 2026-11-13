/**
 * Initial reference lists, to be confirmed or replaced by the client. The seed inserts
 * only missing slugs, so an administrator's later edits (names, order, deactivation,
 * merges) are never overwritten. Slugs are permanent: they appear in public URLs.
 */
type SeedEntry = { slug: string; fr: string; ar: string; en: string };

export const DOMAIN_SEED: readonly SeedEntry[] = [
  {
    slug: "education-formation",
    fr: "Éducation et formation",
    ar: "التعليم والتكوين",
    en: "Education & Training",
  },
  {
    slug: "emploi-carrieres",
    fr: "Emploi et carrières",
    ar: "التشغيل والمسار المهني",
    en: "Employment & Careers",
  },
  {
    slug: "technologie-numerique",
    fr: "Technologie et numérique",
    ar: "التكنولوجيا والرقمنة",
    en: "Technology & Digital",
  },
  {
    slug: "entrepreneuriat-affaires",
    fr: "Entrepreneuriat et affaires",
    ar: "ريادة الأعمال والتجارة",
    en: "Entrepreneurship & Business",
  },
  { slug: "sante", fr: "Santé", ar: "الصحة", en: "Health" },
  {
    slug: "agriculture-peche",
    fr: "Agriculture et pêche",
    ar: "الزراعة والصيد البحري",
    en: "Agriculture & Fisheries",
  },
  { slug: "energie-mines", fr: "Énergie et mines", ar: "الطاقة والمعادن", en: "Energy & Mining" },
  {
    slug: "finance-banque",
    fr: "Finance et banque",
    ar: "المالية والبنوك",
    en: "Finance & Banking",
  },
  { slug: "culture-arts", fr: "Culture et arts", ar: "الثقافة والفنون", en: "Culture & Arts" },
  { slug: "sport", fr: "Sport", ar: "الرياضة", en: "Sport" },
  { slug: "environnement", fr: "Environnement", ar: "البيئة", en: "Environment" },
  {
    slug: "societe-civile-developpement",
    fr: "Société civile et développement",
    ar: "المجتمع المدني والتنمية",
    en: "Civil Society & Development",
  },
  {
    slug: "tourisme-hotellerie",
    fr: "Tourisme et hôtellerie",
    ar: "السياحة والفندقة",
    en: "Tourism & Hospitality",
  },
  {
    slug: "industrie-construction",
    fr: "Industrie et construction",
    ar: "الصناعة والبناء",
    en: "Industry & Construction",
  },
];

export const EVENT_TYPE_SEED: readonly SeedEntry[] = [
  { slug: "forum", fr: "Forum", ar: "منتدى", en: "Forum" },
  { slug: "salon-exposition", fr: "Salon / Exposition", ar: "معرض", en: "Trade fair / Exhibition" },
  { slug: "conference", fr: "Conférence", ar: "مؤتمر", en: "Conference" },
  { slug: "seminaire", fr: "Séminaire", ar: "ندوة", en: "Seminar" },
  {
    slug: "atelier-formation",
    fr: "Atelier / Formation",
    ar: "ورشة / دورة تكوينية",
    en: "Workshop / Training",
  },
  {
    slug: "concours-hackathon",
    fr: "Concours / Hackathon",
    ar: "مسابقة / هاكاثون",
    en: "Competition / Hackathon",
  },
  { slug: "festival", fr: "Festival", ar: "مهرجان", en: "Festival" },
  { slug: "networking", fr: "Networking", ar: "لقاء تواصل مهني", en: "Networking" },
  { slug: "ceremonie", fr: "Cérémonie", ar: "حفل", en: "Ceremony" },
];

export const CITY_SEED: readonly SeedEntry[] = [
  { slug: "nouakchott", fr: "Nouakchott", ar: "نواكشوط", en: "Nouakchott" },
  { slug: "nouadhibou", fr: "Nouadhibou", ar: "نواذيبو", en: "Nouadhibou" },
  { slug: "kiffa", fr: "Kiffa", ar: "كيفة", en: "Kiffa" },
  { slug: "kaedi", fr: "Kaédi", ar: "كيهيدي", en: "Kaedi" },
  { slug: "rosso", fr: "Rosso", ar: "روصو", en: "Rosso" },
  { slug: "zouerate", fr: "Zouérate", ar: "الزويرات", en: "Zouerate" },
  { slug: "atar", fr: "Atar", ar: "أطار", en: "Atar" },
  { slug: "nema", fr: "Néma", ar: "النعمة", en: "Nema" },
  { slug: "aleg", fr: "Aleg", ar: "ألاك", en: "Aleg" },
  { slug: "selibaby", fr: "Sélibaby", ar: "سيلبابي", en: "Selibaby" },
  { slug: "tidjikja", fr: "Tidjikja", ar: "تجكجة", en: "Tidjikja" },
  { slug: "akjoujt", fr: "Akjoujt", ar: "أكجوجت", en: "Akjoujt" },
  { slug: "aioun", fr: "Aïoun", ar: "لعيون", en: "Aioun" },
  { slug: "en-ligne", fr: "En ligne", ar: "عبر الإنترنت", en: "Online" },
];
