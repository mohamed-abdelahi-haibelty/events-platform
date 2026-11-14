import { expect, test } from "vitest";
import { canTransitionOrganizer } from "./status";
const states = ["pending", "approved", "rejected", "suspended"] as const;
for (const actor of ["organizer", "admin"] as const) {
  const allowed =
    actor === "organizer"
      ? ["rejected:pending"]
      : ["pending:approved", "pending:rejected", "approved:suspended", "suspended:approved"];
  for (const from of states)
    for (const to of states) {
      test(`${actor}: ${from} → ${to}`, () =>
        expect(canTransitionOrganizer(from, to, actor)).toBe(allowed.includes(`${from}:${to}`)));
    }
}
