import { describe, expect, it } from "vitest";

import { clickTarget, parsePushPayload } from "./push";

const ORIGIN = "https://events.example";
const valid = {
  id: "n1",
  title: "C’est aujourd’hui : English Night",
  body: "21:00 à Mukhraj 8.",
  url: "/fr/cartes/abc",
  tag: "event-e1",
  icon: "/notifications/icon-192.png",
  badge: "/notifications/badge-96.png",
  actions: [
    { action: "card", title: "Ouvrir ma carte", url: "/fr/cartes/abc" },
    { action: "directions", title: "Itinéraire", url: "/fr/evenements/english-night" },
  ],
};

describe("push payload in the service worker", () => {
  it("reads a valid payload with absolute same-origin addresses", () => {
    const push = parsePushPayload(valid, ORIGIN);
    expect(push?.url).toBe(`${ORIGIN}/fr/cartes/abc`);
    expect(push?.actions.map((entry) => entry.action)).toEqual(["card", "directions"]);
  });

  it("shows nothing for a malformed payload or another site's address", () => {
    expect(parsePushPayload(null, ORIGIN)).toBeNull();
    expect(parsePushPayload({ ...valid, title: "" }, ORIGIN)).toBeNull();
    expect(parsePushPayload({ ...valid, url: "https://evil.example/" }, ORIGIN)).toBeNull();
    expect(parsePushPayload({ ...valid, url: "/api/health" }, ORIGIN)).toBeNull();
  });

  it("drops buttons that would leave the site, keeps two at most", () => {
    const push = parsePushPayload(
      {
        ...valid,
        actions: [
          { action: "out", title: "Out", url: "https://maps.example/" },
          ...valid.actions,
          { action: "third", title: "Third", url: "/fr" },
        ],
      },
      ORIGIN,
    );
    expect(push?.actions.map((entry) => entry.action)).toEqual(["card"]);
  });

  it("a click opens the button's page, else the notification's", () => {
    const push = parsePushPayload(valid, ORIGIN);
    if (!push) throw new Error("payload");
    expect(clickTarget(push, "directions")).toBe(`${ORIGIN}/fr/evenements/english-night`);
    expect(clickTarget(push, "")).toBe(`${ORIGIN}/fr/cartes/abc`);
  });
});
