import type { LocalizedText, QuestionOption } from "@/db/schema/questions";
import type { Locale } from "@/lib/config";

export type { LocalizedText, QuestionOption };

/**
 * Profile fields an event may ask participants to share. They come from the profile
 * (with consent) and are never asked again as typed questions. The order here is the
 * order of the consent screen and of the snapshot.
 */
export const PROFILE_FIELDS = ["email", "phone", "city", "birth_date"] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

/** Always shared on registration, first on the consent screen. */
export const NAME_FIELDS = ["first_name", "last_name"] as const;
export type ConsentField = (typeof NAME_FIELDS)[number] | ProfileField;

/** The organizer's own questions. */
export const QUESTION_KINDS = [
  "short_text",
  "long_text",
  "single_choice",
  "multiple_choice",
] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export type CustomQuestion = {
  id: string;
  kind: QuestionKind;
  label: LocalizedText;
  helpText: LocalizedText;
  options: QuestionOption[];
  isRequired: boolean;
  /** Hidden from new registrants; kept for the answers already given. */
  archived: boolean;
};

export type ProfileQuestion = { id: string; kind: "profile"; profileField: ProfileField };

/** One item of an event's ordered list: a shared profile field or a custom question. */
export type EventQuestion = ProfileQuestion | CustomQuestion;

export function isCustomQuestion(question: EventQuestion): question is CustomQuestion {
  return question.kind !== "profile";
}

/** Whether a kind is answered by choosing among options. */
export function hasOptions(kind: QuestionKind) {
  return kind === "single_choice" || kind === "multiple_choice";
}

/** The custom questions new registrants answer, in order. */
export function activeQuestions(questions: readonly EventQuestion[]): CustomQuestion[] {
  return questions.filter(isCustomQuestion).filter((question) => !question.archived);
}

/**
 * Question text in `locale`, else the event's content language, else any language
 * written (fr → en → ar). Never an empty string while some language has text.
 */
export function questionText(text: LocalizedText, locale: Locale, contentLocale: Locale): string {
  const order: Locale[] = [locale, contentLocale, "fr", "en", "ar"];
  for (const code of order) {
    const value = text[code]?.trim();
    if (value) return value;
  }
  return "";
}

/** A question as the participant form shows it: text in the reader's language. */
export type ShownQuestionText = {
  id: string;
  kind: QuestionKind;
  label: string;
  helpText: string;
  options: { id: string; label: string }[];
  isRequired: boolean;
};

/** The questions new registrants answer, in order, with text in `locale`. */
export function toShownQuestions(
  questions: readonly EventQuestion[],
  locale: Locale,
  contentLocale: Locale,
): ShownQuestionText[] {
  return activeQuestions(questions).map((question) => ({
    id: question.id,
    kind: question.kind,
    label: questionText(question.label, locale, contentLocale),
    helpText: questionText(question.helpText, locale, contentLocale),
    options: question.options
      .map((option) => ({
        id: option.id,
        label: questionText(option.label, locale, contentLocale),
      }))
      .filter((option) => option.label),
    isRequired: question.isRequired,
  }));
}
