import * as launch from "@/app/[locale]/launch/route";
import * as audit from "@/app/api/admin/audit-log/export/route";
import * as auth from "@/app/api/auth/[...all]/route";
import * as qr from "@/app/api/cards/[cardToken]/qr.png/route";
import * as evidence from "@/app/api/claim-evidence/[id]/route";
import * as backup from "@/app/api/cron/backup/route";
import * as cron from "@/app/api/cron/daily/route";
import * as ics from "@/app/api/events/[slug]/ics/route";
import * as health from "@/app/api/health/route";
import * as opened from "@/app/api/notifications/opened/route";
import * as dismissed from "@/app/api/notifications/prompt-dismissed/route";
import * as invoice from "@/app/api/option-invoices/[id]/route";
import * as registrants from "@/app/api/organizer/events/[id]/registrants/export/route";
import * as report from "@/app/api/organizer/events/[id]/report/export/route";
import * as privacy from "@/app/api/privacy/export/route";
import * as document from "@/app/api/private-documents/[id]/route";
import * as push from "@/app/api/push/subscription/route";
import * as reminders from "@/app/api/reminders/off/route";
import * as manifest from "@/app/api/scan/[eventId]/manifest/route";
import * as sync from "@/app/api/scan/[eventId]/sync/route";
import * as uploads from "@/app/api/uploads/sign/route";

import { foreignEndpoint, subscription } from "./actions";

type TestResponse = {
  run: () => Promise<Response>;
  expected: readonly number[];
  json?: null;
};
type RouteCase = {
  entry: string;
  scope: "public" | "account" | "restricted";
  refusal?: TestResponse;
  signedInRefusal?: TestResponse;
};

const params = <T>(value: T) => ({ params: Promise.resolve(value) });
const request = (pathname: string) => new Request(`https://example.test${pathname}`);
const json = (path: string, body: unknown, method = "POST") =>
  new Request(`https://example.test${path}`, {
    method,
    headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" },
    body: JSON.stringify(body),
  });

export function matrixRoutes(ids: {
  eventId: string;
  documentId: string;
  claimId: string;
  invoiceId: string;
  notificationId: string;
}): RouteCase[] {
  const { eventId, documentId, claimId, invoiceId, notificationId } = ids;
  const add = (path: string, method: string, value: Omit<RouteCase, "entry">): RouteCase => ({
    entry: `src/app/${path}/route.ts#${method}`,
    ...value,
  });
  const account = (run: TestResponse["run"]): Omit<RouteCase, "entry"> => ({
    scope: "account",
    refusal: { run, expected: [401, 403] },
  });
  const restricted = (
    run: TestResponse["run"],
    expected = [401, 403],
  ): Omit<RouteCase, "entry"> => ({
    scope: "restricted",
    refusal: { run, expected },
  });
  const publicRoute = (handler: unknown): Omit<RouteCase, "entry"> => {
    if (typeof handler !== "function") throw new Error("Missing route handler");
    return { scope: "public" };
  };
  return [
    add("[locale]/launch", "GET", publicRoute(launch.GET)),
    add(
      "api/admin/audit-log/export",
      "GET",
      restricted(() => audit.GET(request("/api/admin/audit-log/export"))),
    ),
    add("api/auth/[...all]", "GET", {
      scope: "account",
      refusal: {
        run: () => auth.GET(request("/api/auth/get-session")),
        expected: [200],
        json: null,
      },
    }),
    add("api/auth/[...all]", "POST", restricted(auth.POST, [404])),
    add("api/cards/[cardToken]/qr.png", "GET", publicRoute(qr.GET)),
    add(
      "api/claim-evidence/[id]",
      "GET",
      restricted(() =>
        evidence.GET(request(`/api/claim-evidence/${claimId}`), params({ id: claimId })),
      ),
    ),
    add(
      "api/cron/daily",
      "GET",
      restricted(() => cron.GET(request("/api/cron/daily"))),
    ),
    add(
      "api/cron/backup",
      "GET",
      restricted(() => backup.GET(request("/api/cron/backup"))),
    ),
    add("api/events/[slug]/ics", "GET", publicRoute(ics.GET)),
    add("api/health", "GET", publicRoute(health.GET)),
    add("api/notifications/opened", "POST", {
      ...account(() => opened.POST(json("/api/notifications/opened", { id: notificationId }))),
      signedInRefusal: {
        run: () => opened.POST(json("/api/notifications/opened", { id: notificationId })),
        expected: [204],
      },
    }),
    add(
      "api/notifications/prompt-dismissed",
      "POST",
      account(() => dismissed.POST(json("/api/notifications/prompt-dismissed", {}))),
    ),
    add(
      "api/option-invoices/[id]",
      "GET",
      restricted(
        () => invoice.GET(request(`/api/option-invoices/${invoiceId}`), params({ id: invoiceId })),
        [401, 403, 404],
      ),
    ),
    add(
      "api/organizer/events/[id]/registrants/export",
      "GET",
      restricted(() =>
        registrants.GET(
          request(`/api/organizer/events/${eventId}/registrants/export?format=csv`),
          params({ id: eventId }),
        ),
      ),
    ),
    add(
      "api/organizer/events/[id]/report/export",
      "GET",
      restricted(() =>
        report.GET(
          request(`/api/organizer/events/${eventId}/report/export?locale=fr`),
          params({ id: eventId }),
        ),
      ),
    ),
    add(
      "api/privacy/export",
      "GET",
      restricted(() => privacy.GET(request("/api/privacy/export?format=json"))),
    ),
    add(
      "api/private-documents/[id]",
      "GET",
      restricted(() =>
        document.GET(request(`/api/private-documents/${documentId}`), params({ id: documentId })),
      ),
    ),
    add("api/push/subscription", "PUT", {
      ...account(() =>
        push.PUT(
          json("/api/push/subscription", { ...subscription, oldEndpoint: foreignEndpoint }, "PUT"),
        ),
      ),
      signedInRefusal: {
        run: () =>
          push.PUT(
            json(
              "/api/push/subscription",
              {
                ...subscription,
                subscription: { ...subscription.subscription, endpoint: foreignEndpoint },
                oldEndpoint: null,
              },
              "PUT",
            ),
          ),
        expected: [403],
      },
    }),
    add("api/reminders/off", "GET", publicRoute(reminders.GET)),
    add(
      "api/scan/[eventId]/manifest",
      "GET",
      restricted(() => manifest.GET(request(`/api/scan/${eventId}/manifest`), params({ eventId }))),
    ),
    add(
      "api/scan/[eventId]/sync",
      "POST",
      restricted(() =>
        sync.POST(
          json(`/api/scan/${eventId}/sync`, { cursor: null, attempts: [] }),
          params({ eventId }),
        ),
      ),
    ),
    add("api/uploads/sign", "POST", {
      ...account(() =>
        uploads.POST(
          json("/api/uploads/sign", { kind: "event_cover", type: "image/jpeg", size: 100 }),
        ),
      ),
      signedInRefusal: {
        run: () =>
          uploads.POST(
            json("/api/uploads/sign", { kind: "card_artwork", type: "image/jpeg", size: 100 }),
          ),
        expected: [403],
      },
    }),
  ];
}
