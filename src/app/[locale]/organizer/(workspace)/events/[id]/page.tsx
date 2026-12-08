import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";

import { EditorMessagesProvider } from "@/features/events/components/authoring/editor-messages-provider";
import { EventEditor } from "@/features/events/components/authoring/event-editor";
import { getEventForOwner, getFirstPublishedEventId } from "@/features/events/queries";
import { editorStepOf } from "@/features/events/lib/editor-steps";
import { AutomaticPushOffer } from "@/features/notifications/components/automatic-push-offer";
import { getPushPublicKey } from "@/features/notifications/queries";
import { getOrganizerForUser } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventEditor");
  return { title: t("metaTitle") };
}

// Addresses of the former eight steps open the step that now holds them.
const searchSchema = z.object({
  step: z.string().optional().catch(undefined).transform(editorStepOf),
});

/** Another organizer's event, or an unknown one, is simply not found. */
async function ownEvent(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  try {
    return await getEventForOwner(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "FORBIDDEN") return null;
    throw error;
  }
}

async function FirstPublicationOffer({
  eventId,
  organizerId,
}: {
  eventId: string;
  organizerId: string;
}) {
  if (!getPushPublicKey() || (await getFirstPublishedEventId(organizerId)) !== eventId) return null;
  return <AutomaticPushOffer source="first_publication" milestoneId={eventId} />;
}

export default async function EditEventPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organizer/events/[id]">) {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const [{ id }, { step }] = await Promise.all([
    params,
    searchParams.then((value) => searchSchema.parse(value)),
  ]);
  const event = await ownEvent(id);
  if (!event || event.organizerId !== organizer.id) notFound();
  await connection();
  const locale = (await getLocale()) as Locale;
  return (
    <EditorMessagesProvider>
      <EventEditor
        event={event}
        step={step}
        organizer={organizer}
        locale={locale}
        now={new Date()}
      />
      {event.status === "published" && event.submittedAt ? (
        <Suspense fallback={null}>
          <FirstPublicationOffer eventId={id} organizerId={organizer.id} />
        </Suspense>
      ) : null}
    </EditorMessagesProvider>
  );
}
