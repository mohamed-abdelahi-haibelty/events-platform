import type { CustomQuestion, LocalizedText, ProfileField } from "./questions";

type PresetQuestion = Pick<CustomQuestion, "kind" | "isRequired"> & {
  label: Required<LocalizedText>;
  options: Required<LocalizedText>[];
};

/** A starting point for the builder: profile fields to share and questions to ask. */
export type QuestionPreset = { profileFields: ProfileField[]; questions: PresetQuestion[] };

export const QUESTION_PRESETS = {
  /** A student fair (the MauriSup example): level, field of study, programmes of interest. */
  studentForum: {
    profileFields: ["phone", "city"],
    questions: [
      {
        kind: "single_choice",
        isRequired: true,
        label: { fr: "Niveau d’études", ar: "المستوى الدراسي", en: "Level of study" },
        options: [
          {
            fr: "Terminale",
            ar: "السنة النهائية من الثانوية",
            en: "Final year of secondary school",
          },
          { fr: "Baccalauréat obtenu", ar: "حاصل على البكالوريا", en: "Baccalaureate holder" },
          { fr: "Licence", ar: "الإجازة", en: "Bachelor’s degree" },
          { fr: "Master", ar: "الماستر", en: "Master’s degree" },
          { fr: "Doctorat", ar: "الدكتوراه", en: "Doctorate" },
          { fr: "Autre", ar: "أخرى", en: "Other" },
        ],
      },
      {
        kind: "single_choice",
        isRequired: true,
        label: { fr: "Filière", ar: "الشعبة", en: "Field of study" },
        options: [
          { fr: "Sciences et techniques", ar: "العلوم والتقنيات", en: "Science and technology" },
          { fr: "Mathématiques", ar: "الرياضيات", en: "Mathematics" },
          { fr: "Lettres et langues", ar: "الآداب واللغات", en: "Literature and languages" },
          { fr: "Économie et gestion", ar: "الاقتصاد والتسيير", en: "Economics and management" },
          { fr: "Droit", ar: "القانون", en: "Law" },
          { fr: "Santé", ar: "الصحة", en: "Health" },
          { fr: "Autre", ar: "أخرى", en: "Other" },
        ],
      },
      {
        kind: "multiple_choice",
        isRequired: false,
        label: {
          fr: "Programmes qui vous intéressent",
          ar: "البرامج التي تهمك",
          en: "Programmes you are interested in",
        },
        options: [
          { fr: "Licence", ar: "الإجازة", en: "Bachelor’s programmes" },
          { fr: "Master", ar: "الماستر", en: "Master’s programmes" },
          { fr: "Bourses d’études", ar: "المنح الدراسية", en: "Scholarships" },
          { fr: "Études à l’étranger", ar: "الدراسة في الخارج", en: "Studying abroad" },
          { fr: "Formation professionnelle", ar: "التكوين المهني", en: "Vocational training" },
        ],
      },
    ],
  },
  /** Conferences and seminars: who comes, from where, and how they heard of it. */
  conference: {
    profileFields: ["phone", "email"],
    questions: [
      {
        kind: "short_text",
        isRequired: false,
        label: {
          fr: "Organisation ou établissement",
          ar: "المؤسسة أو الهيئة",
          en: "Organisation or institution",
        },
        options: [],
      },
      {
        kind: "short_text",
        isRequired: false,
        label: { fr: "Fonction", ar: "الوظيفة", en: "Job title" },
        options: [],
      },
      {
        kind: "single_choice",
        isRequired: false,
        label: {
          fr: "Comment avez-vous connu l’événement ?",
          ar: "كيف عرفت بالفعالية؟",
          en: "How did you hear about the event?",
        },
        options: [
          { fr: "Réseaux sociaux", ar: "شبكات التواصل الاجتماعي", en: "Social media" },
          { fr: "Bouche-à-oreille", ar: "من شخص أعرفه", en: "Word of mouth" },
          { fr: "Affiche", ar: "ملصق", en: "Poster" },
          { fr: "Presse ou radio", ar: "الصحافة أو الإذاعة", en: "Press or radio" },
          { fr: "Autre", ar: "أخرى", en: "Other" },
        ],
      },
    ],
  },
  /** Workshops and trainings: the participant's level and what they expect. */
  workshop: {
    profileFields: ["phone", "email"],
    questions: [
      {
        kind: "single_choice",
        isRequired: true,
        label: {
          fr: "Votre niveau dans ce domaine",
          ar: "مستواك في هذا المجال",
          en: "Your level in this field",
        },
        options: [
          { fr: "Débutant", ar: "مبتدئ", en: "Beginner" },
          { fr: "Intermédiaire", ar: "متوسط", en: "Intermediate" },
          { fr: "Avancé", ar: "متقدم", en: "Advanced" },
        ],
      },
      {
        kind: "long_text",
        isRequired: false,
        label: {
          fr: "Qu’attendez-vous de cette formation ?",
          ar: "ماذا تنتظر من هذا التكوين؟",
          en: "What do you expect from this training?",
        },
        options: [],
      },
    ],
  },
  /** Competitions and hackathons: the team and its skills. */
  hackathon: {
    profileFields: ["phone", "email"],
    questions: [
      {
        kind: "short_text",
        isRequired: false,
        label: { fr: "Nom de l’équipe", ar: "اسم الفريق", en: "Team name" },
        options: [],
      },
      {
        kind: "multiple_choice",
        isRequired: false,
        label: { fr: "Vos compétences", ar: "مهاراتك", en: "Your skills" },
        options: [
          { fr: "Développement", ar: "البرمجة", en: "Development" },
          { fr: "Design", ar: "التصميم", en: "Design" },
          { fr: "Données", ar: "البيانات", en: "Data" },
          { fr: "Gestion de projet", ar: "إدارة المشاريع", en: "Project management" },
          { fr: "Autre", ar: "أخرى", en: "Other" },
        ],
      },
    ],
  },
  /** Any other event: the participant's organisation and how they heard of it. */
  general: {
    profileFields: ["phone"],
    questions: [
      {
        kind: "short_text",
        isRequired: false,
        label: {
          fr: "Organisation ou entreprise",
          ar: "المؤسسة أو الشركة",
          en: "Organisation or company",
        },
        options: [],
      },
      {
        kind: "single_choice",
        isRequired: false,
        label: {
          fr: "Comment avez-vous connu l’événement ?",
          ar: "كيف عرفت بالفعالية؟",
          en: "How did you hear about the event?",
        },
        options: [
          { fr: "Réseaux sociaux", ar: "شبكات التواصل الاجتماعي", en: "Social media" },
          { fr: "Bouche-à-oreille", ar: "من شخص أعرفه", en: "Word of mouth" },
          { fr: "Affiche", ar: "ملصق", en: "Poster" },
          { fr: "Presse ou radio", ar: "الصحافة أو الإذاعة", en: "Press or radio" },
          { fr: "Autre", ar: "أخرى", en: "Other" },
        ],
      },
    ],
  },
} as const satisfies Record<string, QuestionPreset>;
export type QuestionPresetName = keyof typeof QUESTION_PRESETS;

/** The template that fits each event type (taxonomy slug); "general" for the others. */
const PRESET_BY_TYPE: Readonly<Record<string, QuestionPresetName>> = {
  forum: "studentForum",
  conference: "conference",
  seminaire: "conference",
  "atelier-formation": "workshop",
  "concours-hackathon": "hackathon",
};

/** The template suggested for an event of this type (its slug), or with no type yet. */
export function suggestedPreset(typeSlug: string | null): QuestionPresetName {
  return (typeSlug && PRESET_BY_TYPE[typeSlug]) || "general";
}

/** Every template, the one suggested for the event's type first. */
export function presetOrder(typeSlug: string | null): QuestionPresetName[] {
  const first = suggestedPreset(typeSlug);
  return [
    first,
    ...(Object.keys(QUESTION_PRESETS) as QuestionPresetName[]).filter((name) => name !== first),
  ];
}

/**
 * The preset's questions with new ids. Once people registered, new questions may only
 * be optional, so they are added as optional.
 */
export function presetQuestions(
  preset: QuestionPreset,
  newId: () => string,
  hasRegistrations: boolean,
): CustomQuestion[] {
  return preset.questions.map((question) => ({
    id: newId(),
    kind: question.kind,
    label: { ...question.label },
    helpText: {},
    options: question.options.map((label) => ({ id: newId(), label: { ...label } })),
    isRequired: question.isRequired && !hasRegistrations,
    archived: false,
  }));
}
