/**
 * Web push in the service worker: reading what the server sent and where a click goes.
 * Pure, so it is tested without a worker. Anything malformed shows nothing.
 */
export type WorkerPush = {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  icon: string;
  badge: string;
  actions: { action: string; title: string; url: string }[];
};

const isText = (value: unknown, max = 2048): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

/** Same-origin page addresses only, never the API or another site. */
export function ownPageUrl(value: string, origin: string): string | null {
  try {
    const url = new URL(value, origin);
    return url.origin === origin && !url.pathname.startsWith("/api/") ? url.href : null;
  } catch {
    return null;
  }
}

export function parsePushPayload(data: unknown, origin: string): WorkerPush | null {
  if (typeof data !== "object" || data === null) return null;
  const value = data as Record<string, unknown>;
  const { id, title, body, url, tag, icon, badge, actions } = value;
  if (![id, title, body, url, tag, icon, badge].every((field) => isText(field))) return null;
  const pageUrl = ownPageUrl(url as string, origin);
  if (!pageUrl) return null;
  const buttons = Array.isArray(actions) ? actions : [];
  return {
    id: id as string,
    title: title as string,
    body: body as string,
    url: pageUrl,
    tag: tag as string,
    icon: icon as string,
    badge: badge as string,
    actions: buttons.slice(0, 2).flatMap((entry: unknown) => {
      if (typeof entry !== "object" || entry === null) return [];
      const button = entry as Record<string, unknown>;
      const target = isText(button.url) ? ownPageUrl(button.url, origin) : null;
      return isText(button.action, 64) && isText(button.title, 80) && target
        ? [{ action: button.action, title: button.title, url: target }]
        : [];
    }),
  };
}

/** The page a click opens: the button's own page, else the notification's. */
export function clickTarget(push: WorkerPush, action: string): string {
  return push.actions.find((entry) => entry.action === action)?.url ?? push.url;
}
