"use client";

import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useEffectEvent, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import type { EditorStep } from "../../schemas";
import { sectionId } from "./section-id";
import { type SaveState, SectionsContext, useSections } from "./sections";

/**
 * An added event on one page: every section and the team's cards are saved together, with
 * the bar that stays in view or with Ctrl/Cmd + S. Nothing is saved on its own, because a
 * save of a live listing is public at once.
 */
export function EventDesk({
  initialStep,
  editable,
  missingFields,
  children,
}: {
  initialStep: EditorStep;
  /** A cancelled or archived listing has only the team's cards to save. */
  editable: boolean;
  missingFields: readonly string[];
  children: ReactNode;
}) {
  const t = useTranslations("eventEditor");
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const { api, state, busy } = useSections(false, missingFields);

  async function save() {
    await api.saveAll();
  }
  // Saved, from the bar or after confirming a new date: what is missing, the preview and
  // the history follow.
  const settled = state === "saved" && !busy;
  useEffect(() => {
    if (settled) startTransition(() => router.refresh());
  }, [settled, router]);
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== "s" || !(event.metaKey || event.ctrlKey) || event.altKey)
      return;
    event.preventDefault();
    if (!busy) void save();
  });
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  // An address with a step opens the page at that section.
  useEffect(() => {
    if (editable && initialStep !== "basics" && initialStep !== "review" && !window.location.hash)
      document.getElementById(sectionId(initialStep))?.scrollIntoView();
  }, [editable, initialStep]);

  const status: Record<SaveState, string> = {
    idle: t("save.none"),
    dirty: t("save.unsaved"),
    saving: t("save.saving"),
    saved: t("save.saved"),
    error: t("save.error"),
  };
  return (
    <SectionsContext value={api}>
      {children}
      <div className="sticky bottom-3 z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-full border border-border bg-card py-2 ps-5 pe-2 shadow-lg max-sm:rounded-lg max-sm:px-3">
        <p role="status" aria-live="polite" className="text-small font-semibold">
          {status[state]}
        </p>
        <Button
          type="button"
          size="md"
          className="max-sm:w-full"
          disabled={busy || refreshing}
          aria-keyshortcuts="Control+S Meta+S"
          onClick={() => void save()}
        >
          <CheckIcon aria-hidden />
          {t("saveChanges")}
        </Button>
      </div>
    </SectionsContext>
  );
}
