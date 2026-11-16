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
} as const satisfies Record<string, QuestionPreset>;
export type QuestionPresetName = keyof typeof QUESTION_PRESETS;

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
