import { expect, test } from "vitest";

import { artworkStep } from "./artwork-steps";

test.each([
  [{ submission: null, review: null, live: false }, "design"],
  [{ submission: "withdrawn", review: null, live: false }, "design"],
  [{ submission: "submitted", review: null, live: false }, "check"],
  [{ submission: "in_progress", review: null, live: false }, "hec"],
  [{ submission: "template_ready", review: "pending", live: false }, "approval"],
  [{ submission: "template_ready", review: "changes_requested", live: false }, "approval"],
  [{ submission: "template_ready", review: "approved", live: true }, "live"],
  [{ submission: null, review: "approved", live: true }, "live"],
  // A new file for a live card restarts the check.
  [{ submission: "submitted", review: "approved", live: true }, "check"],
] as const)("%j → %s", (input, step) => {
  expect(artworkStep(input)).toBe(step);
});
