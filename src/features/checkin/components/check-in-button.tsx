"use client";

import { CheckIcon, LoaderCircleIcon, RotateCcwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CHECKIN } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { checkInAction, removeCheckInAction } from "../actions";
import { useDoorLoop } from "./door-loop";

const subscribe = () => () => undefined;

type Props = {
  eventId: string;
  eventDayId: string;
  registrationId: string;
  /** The person's name, kept above the search once they are validated. */
  name: string;
  /** This is the single result Enter in the search validates. */
  enterTarget?: boolean;
  override: boolean;
  disabled: boolean;
  allowCorrections?: boolean;
  timeZone: string;
  /** Today's check-in as the server last saw it. */
  present: { id: string; label: string } | null;
};

type State =
  | { kind: "idle"; message?: string }
  | { kind: "pending" }
  | { kind: "done"; checkInId: string; label: string; undoable: boolean }
  | { kind: "failed"; message: string }
  | { kind: "correcting"; error?: string }
  | { kind: "removing" };

/**
 * One registrant's validation: "Validate" in one tap, shown as pending at once, then
 * present with a short undo; a failure says so and offers a retry (nothing is queued).
 * A check-in seen earlier can be corrected with a reason. The attempt keeps its UUID
 * across retries, so a request that did reach the server is never counted twice.
 * In the organizer's door loop a validation instead clears the search for the next
 * person and moves them, with the undo, above it. When validation is closed, the row
 * says where the person stands without a dead button.
 */
export function CheckInButton({
  eventId,
  eventDayId,
  registrationId,
  name,
  enterTarget = false,
  override,
  disabled,
  timeZone,
  present,
  allowCorrections = true,
}: Props) {
  const t = useTranslations("checkIn");
  const locale = useLocale();
  const router = useRouter();
  const loop = useDoorLoop();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [state, setState] = useState<State>({ kind: "idle" });
  const attempt = useRef<string | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const undoable = state.kind === "done" && state.undoable;
  useEffect(() => {
    if (!undoable) return;
    const timer = setTimeout(
      () =>
        setState((current) =>
          current.kind === "done" ? { ...current, undoable: false } : current,
        ),
      CHECKIN.undoSeconds * 1000,
    );
    return () => clearTimeout(timer);
  }, [undoable]);

  const time = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
      timeZone,
    }).format(new Date(iso));
  const methods = {
    qr: t("method.qr"),
    manual: t("method.manual"),
    walk_in: t("method.walk_in"),
  } as const;

  // Enter in the search validates the single result (never twice while pending).
  useEffect(() => {
    if (!loop || !enterTarget || disabled) return;
    return loop.register("enter", () => {
      if (state.kind !== "pending") void validate();
    });
  });

  async function validate() {
    attempt.current ??= crypto.randomUUID();
    setState({ kind: "pending" });
    try {
      const result = await checkInAction(
        { eventId, eventDayId, registrationId, override, clientUuid: attempt.current },
        locale,
      );
      if (!result.ok) {
        // A refusal is final for this attempt; a new tap is a new attempt.
        attempt.current = null;
        setState({ kind: "failed", message: result.error.message });
        return;
      }
      attempt.current = null;
      const { outcome, checkInId, at, method } = result.data;
      if (outcome === "already_used")
        setState({
          kind: "idle",
          message: t("row.alreadyPresent", { time: time(at), method: methods[method] }),
        });
      else if (loop) {
        // The door loop: the person moves above the search, which empties for the next.
        loop.setRecent({
          kind: "present",
          name,
          checkInId,
          label: t("row.present", { time: time(at), method: methods[method] }),
          undoUntil: allowCorrections ? Date.now() + CHECKIN.undoSeconds * 1000 : null,
        });
        setState({ kind: "idle" });
        loop.run("clearSearch");
      } else
        setState({
          kind: "done",
          checkInId,
          label: t("row.present", { time: time(at), method: methods[method] }),
          undoable: allowCorrections,
        });
      router.refresh();
    } catch {
      setState({
        kind: "failed",
        message: navigator.onLine ? t("row.failed") : t("row.offline"),
      });
    }
  }

  async function remove(checkInId: string, reason: string | null) {
    setState({ kind: "removing" });
    try {
      const result = await removeCheckInAction({ eventId, checkInId, reason }, locale);
      if (!result.ok) {
        setState(
          reason === null
            ? { kind: "failed", message: result.error.message }
            : { kind: "correcting", error: result.error.message },
        );
        return;
      }
      setState({ kind: "idle", message: reason === null ? t("row.undone") : t("row.removed") });
      router.refresh();
    } catch {
      setState({ kind: "failed", message: t("row.offline") });
    }
  }

  const status = (message: string | undefined) =>
    message ? (
      <p role="status" className="w-full text-small font-medium text-muted-foreground">
        {message}
      </p>
    ) : null;

  if (state.kind === "done")
    return (
      <div className="flex flex-wrap items-center justify-end gap-2" data-state="done">
        <StatusBadge status="present" label={state.label} />
        {state.undoable ? (
          <Button
            type="button"
            variant="ghost"
            className="bg-muted"
            onClick={() => void remove(state.checkInId, null)}
          >
            <RotateCcwIcon aria-hidden />
            {t("row.undo")}
          </Button>
        ) : null}
        {state.undoable
          ? status(t("row.justValidated", { seconds: String(CHECKIN.undoSeconds) }))
          : null}
      </div>
    );

  const shown = state.kind === "idle" || state.kind === "failed" ? present : null;
  if (present && (shown || state.kind === "correcting" || state.kind === "removing"))
    return (
      <div
        className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto"
        data-state="present"
      >
        <StatusBadge status="present" label={present.label} />
        {state.kind === "correcting" || state.kind === "removing" ? (
          <form
            className="flex w-full flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = reasonRef.current?.value.trim() ?? "";
              if (reason.length < CHECKIN.reasonMinLength) {
                reasonRef.current?.focus();
                return;
              }
              void remove(present.id, reason);
            }}
          >
            <Label htmlFor={`reason-${registrationId}`}>{t("row.reasonLabel")}</Label>
            <Textarea
              ref={reasonRef}
              id={`reason-${registrationId}`}
              required
              minLength={CHECKIN.reasonMinLength}
              maxLength={CHECKIN.reasonMaxLength}
              placeholder={t("row.reasonPlaceholder")}
              aria-invalid={state.kind === "correcting" && state.error ? true : undefined}
            />
            {state.kind === "correcting" && state.error ? (
              <p role="alert" className="text-small text-destructive">
                {state.error}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setState({ kind: "idle" })}>
                {t("row.keep")}
              </Button>
              <Button type="submit" variant="destructive" disabled={state.kind === "removing"}>
                {t("row.remove")}
              </Button>
            </div>
          </form>
        ) : allowCorrections && !disabled ? (
          <Button
            type="button"
            variant="ghost"
            className="bg-muted"
            disabled={disabled || !hydrated}
            onClick={() => setState({ kind: "correcting" })}
          >
            {t("row.correct")}
          </Button>
        ) : null}
        {state.kind === "idle" ? status(state.message) : null}
      </div>
    );

  const pending = state.kind === "pending";
  if (disabled && state.kind === "idle")
    return (
      <span className="text-xs font-semibold text-muted-foreground" data-state="closed">
        {t("row.notArrived")}
      </span>
    );
  return (
    <div className="flex flex-wrap items-center justify-end gap-2" data-state={state.kind}>
      {state.kind === "failed" ? null : (
        <span className="text-xs font-semibold text-muted-foreground max-sm:sr-only">
          {t("row.notArrived")}
        </span>
      )}
      <Button
        type="button"
        size="md"
        disabled={disabled || !hydrated || pending}
        aria-busy={pending || undefined}
        onClick={() => void validate()}
      >
        {pending ? (
          <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
        ) : (
          <CheckIcon aria-hidden />
        )}
        {pending
          ? t("row.validating")
          : state.kind === "failed"
            ? t("row.retry")
            : t("row.validate")}
      </Button>
      {state.kind === "failed" ? (
        <p role="alert" className="w-full text-small font-medium text-destructive">
          {state.message}
        </p>
      ) : null}
      {state.kind === "idle" ? status(state.message) : null}
    </div>
  );
}
