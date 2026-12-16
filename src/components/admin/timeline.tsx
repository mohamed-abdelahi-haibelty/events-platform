export type TimelineEntry = {
  id: string;
  /** What happened, translated ("Demande vérifiée"). */
  label: string;
  /** Who did it, already resolved to a display name. */
  actor: string;
  /** ISO timestamp for `<time dateTime>`. */
  at: string;
  /** The same instant, formatted for the reader's locale. */
  atLabel: string;
  /** The administrator's written reason, for decisions that carry one. */
  reason?: string | null;
};

/** The audit entries of one entity, newest first: what, who, when and why. */
export function Timeline({
  label,
  entries,
  empty,
}: {
  label: string;
  entries: readonly TimelineEntry[];
  empty: string;
}) {
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol aria-label={label} className="flex flex-col gap-3 border-s-2 border-border ps-4">
      {entries.map((entry) => (
        <li key={entry.id} className="relative flex flex-col gap-0.5">
          <span
            aria-hidden
            className="absolute -start-5.25 top-1.5 size-2.5 rounded-full bg-foreground"
          />
          <p className="text-sm font-bold">{entry.label}</p>
          <p className="text-xs wrap-anywhere text-muted-foreground">
            <bdi>{entry.actor}</bdi> · <time dateTime={entry.at}>{entry.atLabel}</time>
          </p>
          {entry.reason ? (
            <p
              dir="auto"
              className="mt-1 rounded-sm bg-muted px-3 py-2 text-sm wrap-anywhere whitespace-pre-line"
            >
              {entry.reason}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
