import { expect, test } from "vitest";

import { pickSimilar } from "./similar-events";

const event = (id: string, domainId: string | null, cityId: string | null) => ({
  id,
  domainId,
  cityId,
});

test("the closest events come first, without the event itself or repeats", () => {
  const same = event("same", "music", "kiffa");
  const candidates = [
    event("self", "music", "kiffa"),
    event("other", "health", "atar"),
    event("city", "health", "kiffa"),
    event("domain", "music", "atar"),
    same,
    same,
  ];
  const picked = pickSimilar(event("self", "music", "kiffa"), candidates, 3);
  expect(picked.map(({ id }) => id)).toEqual(["same", "domain", "city"]);
});

test("an event without domain or city gets the soonest ones", () => {
  const candidates = [event("a", null, null), event("b", "music", null)];
  expect(pickSimilar(event("x", null, null), candidates, 1).map(({ id }) => id)).toEqual(["a"]);
});
