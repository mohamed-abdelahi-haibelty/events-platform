import http from "k6/http";
import { sleep } from "k6";
import { scenario } from "k6/execution";
import { Counter, Rate, Trend } from "k6/metrics";
import { SharedArray } from "k6/data";

const [fixture] = new SharedArray("synthetic preview fixtures", () => [
  JSON.parse(open(__ENV.LOAD_FIXTURES)),
]);
const mode = __ENV.LOAD_SCENARIO;
const cached = new Rate("cdn_cache_hit");
const prerendered = new Counter("cdn_prerender");
const confirmed = new Counter("registrations_confirmed");
const full = new Counter("registrations_full");
const rejected = new Counter("unexpected_outcomes");
const synced = new Counter("checkins_synced");
const registrationTime = new Trend("registration_latency", true);

const plans = {
  browsing: {
    scenarios: {
      browse: {
        executor: "constant-arrival-rate",
        rate: 10,
        timeUnit: "1s",
        duration: "30s",
        preAllocatedVUs: 16,
        maxVUs: 24,
        exec: "browse",
      },
    },
    thresholds: {
      cdn_cache_hit: ["rate>=0.95"],
      http_req_failed: ["rate==0"],
      http_req_waiting: ["p(95)<600"],
      dropped_iterations: ["count==0"],
    },
  },
  registration: {
    scenarios: {
      rush: {
        executor: "constant-arrival-rate",
        rate: 10,
        timeUnit: "1s",
        duration: "50s",
        preAllocatedVUs: 12,
        maxVUs: 32,
        gracefulStop: "10s",
        exec: "rush",
      },
    },
    thresholds: {
      registrations_confirmed: ["count==300"],
      registrations_full: ["count==200"],
      unexpected_outcomes: ["count==0"],
      registration_latency: ["p(95)<2000"],
      dropped_iterations: ["count==0"],
    },
  },
  eventDay: {
    scenarios: {
      scanner: {
        executor: "per-vu-iterations",
        vus: 5,
        iterations: 20,
        maxDuration: "32m",
        exec: "scan",
      },
      organizer: {
        executor: "constant-arrival-rate",
        rate: 2,
        timeUnit: "1m",
        duration: "30m",
        preAllocatedVUs: 1,
        maxVUs: 2,
        exec: "organizer",
      },
    },
    thresholds: {
      checkins_synced: ["count==2000"],
      unexpected_outcomes: ["count==0"],
      dropped_iterations: ["count==0"],
    },
  },
};
if (!Object.hasOwn(plans, mode)) throw new Error("Use browsing, registration or eventDay.");
export const options = {
  ...plans[mode],
  discardResponseBodies: true,
  maxRedirects: 0,
  setupTimeout: "6m",
};

const common = { DNT: "1", "Sec-Fetch-Site": "same-origin" };
const browsingPaths = [
  "/fr/evenements",
  "/ar/events",
  "/fr/evenements/launch-audit-event-1",
  "/ar/events/launch-audit-event-1",
  "/fr/evenements/launch-audit-event-2",
  "/ar/events/launch-audit-event-2",
];

function headerValues(cookie) {
  return cookie ? { ...common, Cookie: `${fixture.cookieName}=${cookie}` } : common;
}

export function setup() {
  const health = http.get(`${fixture.base}/api/health?db=1`, { responseType: "text" });
  const robots = health.headers["X-Robots-Tag"] || "";
  if (health.status !== 200 || !robots.includes("noindex") || health.json("database") !== "ok")
    throw new Error("Use a ready, non-indexable preview.");
  const samplePath = browsingPaths[mode === "eventDay" ? 4 : 2];
  const sample = http.get(`${fixture.base}${samplePath}`, {
    headers: common,
    responseType: "text",
  });
  if (sample.status !== 200 || !sample.body.includes("Événement de mesure"))
    throw new Error(`The synthetic event was unavailable in preview (HTTP ${sample.status}).`);
  if (mode === "browsing") {
    for (const route of browsingPaths) {
      let warmed = false;
      for (let attempt = 0; attempt < 3 && !warmed; attempt++) {
        const reply = http.get(fixture.base + route, { headers: common });
        warmed = reply.status === 200 && reply.headers["X-Vercel-Cache"] === "HIT";
      }
      if (!warmed) throw new Error(`Preview CDN did not warm ${route}.`);
    }
    // Leave the warmed cache idle long enough for the temporary Neon compute to suspend.
    sleep(330);
  }
}

export function browse() {
  const index = scenario.iterationInTest;
  if (index >= 300) return;
  const path = browsingPaths[index % browsingPaths.length];
  const result = http.get(fixture.base + path, { headers: common, tags: { name: "catalogue" } });
  const cacheStatus = result.headers["X-Vercel-Cache"];
  cached.add(result.status === 200 && cacheStatus === "HIT");
  prerendered.add(Number(cacheStatus === "PRERENDER"));
}

export function rush() {
  const index = scenario.iterationInTest;
  // The arrival scheduler can yield a final slot at the boundary. Send exactly 500
  // requests even when the scheduler supplies that extra iteration.
  if (index >= 500) return;
  if (fixture.participants.length !== 500) throw new Error("Expected 500 fixture participants.");
  const { path, action, contentType, body } = fixture.action;
  const result = http.post(fixture.base + path, body, {
    headers: {
      ...headerValues(fixture.participants[index]),
      Origin: fixture.base,
      Accept: "text/x-component",
      "Content-Type": contentType,
      "Next-Action": action,
    },
    responseType: "text",
    tags: { name: "register" },
  });
  registrationTime.add(result.timings.duration);
  const isConfirmed =
    result.status === 200 && /"ok":true,"data":\{"registrationId"/.test(result.body);
  const isFull = result.status === 200 && /"code":"EVENT_FULL"/.test(result.body);
  confirmed.add(Number(isConfirmed));
  full.add(Number(isFull));
  rejected.add(Number(!isConfirmed && !isFull));
}

const attemptsPerBatch = 20;
const deviceId = crypto.randomUUID();

export function scan() {
  const offset = scenario.iterationInTest * attemptsPerBatch;
  const { eventId, dayId, registrations, organizerCookie } = fixture.scan;
  const started = Date.now();
  const attempts = registrations.slice(offset, offset + attemptsPerBatch).map((registrationId) => ({
    clientUuid: crypto.randomUUID(),
    registrationId,
    eventDayId: dayId,
    deviceId,
    scannedAt: new Date().toISOString(),
    method: "manual",
  }));
  const result = http.post(
    `${fixture.base}/api/scan/${eventId}/sync`,
    JSON.stringify({ cursor: null, attempts }),
    {
      headers: { ...headerValues(organizerCookie), "Content-Type": "application/json" },
      responseType: "text",
      tags: { name: "scanner-sync" },
    },
  );
  const items = result.status === 200 ? result.json("results") : null;
  const successes = Array.isArray(items)
    ? items.filter(({ outcome }) => outcome === "synced").length
    : 0;
  synced.add(successes);
  rejected.add(attempts.length - successes);
  sleep(Math.max(0, 90 - (Date.now() - started) / 1000));
}

export function organizer() {
  const { eventId, organizerCookie } = fixture.scan;
  const result = http.get(`${fixture.base}/fr/organizer/events/${eventId}/check-in`, {
    headers: headerValues(organizerCookie),
    tags: { name: "live-list" },
  });
  rejected.add(Number(result.status !== 200));
}
