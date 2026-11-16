import "server-only";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { eventQuestions } from "@/db/schema/questions";
import { registrations } from "@/db/schema/registrations";
import { questionEditIssues } from "@/features/registrations/lib/question-edits";
import {
  isCustomQuestion,
  type CustomQuestion,
  type EventQuestion,
} from "@/features/registrations/lib/questions";
import { REGISTRATION_QUESTIONS } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

import type { LockedEvent } from "./authoring";
import type { QuestionsStepInput } from "./schemas";

type Reader = Database | Transaction;

/** An event's questions in order: shared profile fields and custom ones (archived too). */
export async function listQuestions(db: Reader, eventId: string): Promise<EventQuestion[]> {
  const rows = await db
    .select({
      id: eventQuestions.id,
      kind: eventQuestions.kind,
      profileField: eventQuestions.profileField,
      label: eventQuestions.label,
      helpText: eventQuestions.helpText,
      options: eventQuestions.options,
      isRequired: eventQuestions.isRequired,
      archivedAt: eventQuestions.archivedAt,
    })
    .from(eventQuestions)
    .where(eq(eventQuestions.eventId, eventId))
    .orderBy(asc(eventQuestions.position), asc(eventQuestions.id))
    .limit(REGISTRATION_QUESTIONS.maxStoredQuestions + 10);
  return rows.flatMap((row): EventQuestion[] => {
    if (row.kind === "profile")
      return row.profileField
        ? [{ id: row.id, kind: "profile", profileField: row.profileField }]
        : [];
    return [
      {
        id: row.id,
        kind: row.kind,
        label: row.label ?? {},
        helpText: row.helpText ?? {},
        options: row.options,
        isRequired: row.isRequired,
        archived: row.archivedAt !== null,
      },
    ];
  });
}

/**
 * Whether anyone ever registered (cancelled registrations keep their answers too).
 * Read under the event lock, which registering also takes, so it cannot go stale.
 */
export async function hasRegistrations(db: Reader, eventId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: registrations.id })
    .from(registrations)
    .where(eq(registrations.eventId, eventId))
    .limit(1);
  return row !== undefined;
}

/**
 * Saves the questions step of a locked, editable event. Once people registered, only
 * changes that keep their answers valid are accepted (`questionEditIssues`). Question
 * ids come from the editor; an id that belongs to another event is refused.
 */
export async function saveQuestions(
  tx: Transaction,
  event: LockedEvent,
  input: QuestionsStepInput,
) {
  // The labels were checked in this language; it changed since the page was opened.
  if (input.contentLocale !== event.contentLocale) throw new AppError("VALIDATION_FAILED");
  const saved = (await listQuestions(tx, event.id)).filter(isCustomQuestion);
  const after: CustomQuestion[] = input.questions;
  if (questionEditIssues(saved, after, await hasRegistrations(tx, event.id)).length)
    throw new AppError("QUESTION_CHANGE_REFUSED");

  const savedById = new Map(saved.map((question) => [question.id, question]));
  const added = after.filter((question) => !savedById.has(question.id));
  if (added.length) {
    const taken = await tx
      .select({ id: eventQuestions.id })
      .from(eventQuestions)
      .where(
        inArray(
          eventQuestions.id,
          added.map((question) => question.id),
        ),
      )
      .limit(1);
    if (taken.length) throw new AppError("VALIDATION_FAILED");
  }

  // Profile fields first (their order is fixed), then the custom questions in order.
  await tx
    .delete(eventQuestions)
    .where(and(eq(eventQuestions.eventId, event.id), eq(eventQuestions.kind, "profile")));
  const kept = after.map((question) => question.id);
  await tx
    .delete(eventQuestions)
    .where(
      and(
        eq(eventQuestions.eventId, event.id),
        kept.length ? notInArray(eventQuestions.id, kept) : undefined,
      ),
    );
  if (input.profileFields.length)
    await tx.insert(eventQuestions).values(
      input.profileFields.map((profileField, position) => ({
        eventId: event.id,
        position,
        kind: "profile" as const,
        profileField,
        isRequired: true,
      })),
    );

  const now = new Date();
  const offset = input.profileFields.length;
  for (const [index, question] of after.entries()) {
    const previous = savedById.get(question.id);
    const values = {
      position: offset + index,
      kind: question.kind,
      label: question.label,
      helpText: Object.keys(question.helpText).length ? question.helpText : null,
      options: question.options,
      isRequired: question.isRequired,
    };
    if (previous) {
      // An archived question keeps its archive date; a restored one loses it.
      const archive = question.archived
        ? previous.archived
          ? {}
          : { archivedAt: now }
        : { archivedAt: null };
      await tx
        .update(eventQuestions)
        .set({ ...values, ...archive })
        .where(and(eq(eventQuestions.id, question.id), eq(eventQuestions.eventId, event.id)));
    } else {
      await tx.insert(eventQuestions).values({
        id: question.id,
        eventId: event.id,
        ...values,
        archivedAt: question.archived ? now : null,
      });
    }
  }
}

/** A duplicated event asks the same questions (new ids; archived ones are left out). */
export async function copyQuestions(tx: Transaction, fromEventId: string, toEventId: string) {
  const questions = (await listQuestions(tx, fromEventId)).filter(
    (question) => !isCustomQuestion(question) || !question.archived,
  );
  if (!questions.length) return;
  await tx.insert(eventQuestions).values(
    questions.map((question, position) =>
      question.kind === "profile"
        ? {
            eventId: toEventId,
            position,
            kind: "profile" as const,
            profileField: question.profileField,
            isRequired: true,
          }
        : {
            eventId: toEventId,
            position,
            kind: question.kind,
            label: question.label,
            helpText: Object.keys(question.helpText).length ? question.helpText : null,
            options: question.options,
            isRequired: question.isRequired,
          },
    ),
  );
}
