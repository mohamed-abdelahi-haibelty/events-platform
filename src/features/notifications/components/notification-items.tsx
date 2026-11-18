import type { NotificationGroup, PresentedNotification } from "../present";

/**
 * The notifications, newest first, under "Today", "This week", "Earlier"; unread ones
 * carry a dot and "New". Each opens its page. Shared by the page and the panel.
 */
export function NotificationItems({
  items,
  labels,
  grouped = true,
}: {
  items: readonly PresentedNotification[];
  labels: Record<NotificationGroup, string> & { new: string };
  grouped?: boolean;
}) {
  const groups = (["today", "thisWeek", "earlier"] as const)
    .map((group) => ({ group, entries: items.filter((item) => item.group === group) }))
    .filter(({ entries }) => entries.length > 0);
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ group, entries }) => (
        <section key={group} aria-label={labels[group]}>
          {grouped ? (
            <h2 className="mb-2 px-1 text-caption font-bold tracking-wide text-muted-foreground uppercase">
              {labels[group]}
            </h2>
          ) : null}
          <ul className="flex flex-col gap-2">
            {entries.map((item) => (
              <li key={item.id}>
                {/* Stored paths are already localised (`/fr/cartes/…`). */}
                <a
                  href={item.url}
                  data-testid="notification-item"
                  className="flex gap-3 rounded-md bg-card p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span
                    aria-hidden
                    className={
                      item.unread
                        ? "mt-1.5 size-2.5 shrink-0 rounded-full bg-success"
                        : "mt-1.5 size-2.5 shrink-0"
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-small font-bold">{item.title}</span>
                      <span className="shrink-0 text-caption text-muted-foreground">
                        {item.when}
                      </span>
                    </span>
                    <span className="mt-1 block text-small text-muted-foreground">{item.body}</span>
                    {item.unread ? (
                      <span className="mt-2 inline-block rounded-full bg-brand-lime px-2 py-0.5 text-caption font-bold">
                        {labels.new}
                      </span>
                    ) : null}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
