import { expect, test } from "vitest";
import { canTransitionEvent } from "./status";

const states = ["draft", "submitted", "published", "rejected", "cancelled", "archived"] as const;
for (const actor of ["organizer", "admin"] as const) {
  for (const seeded of [false, true]) {
    const allowed =
      actor === "organizer"
        ? ["draft:submitted", "rejected:submitted", "submitted:draft", "published:cancelled"]
        : [
            "submitted:published",
            "submitted:rejected",
            "published:cancelled",
            "published:archived",
            ...(seeded ? ["draft:published"] : []),
          ];
    for (const from of states)
      for (const to of states) {
        test(`${actor} ${seeded ? "seeded" : "owned"}: ${from} → ${to}`, () => {
          expect(canTransitionEvent(from, to, actor, seeded)).toBe(
            allowed.includes(`${from}:${to}`) && !(actor === "organizer" && seeded),
          );
        });
      }
  }
}
