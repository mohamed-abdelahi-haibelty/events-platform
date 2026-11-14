import { expect, test } from "vitest";
import { eventTag, eventSlugTag, eventsListTag, organizerTag, taxonomyTag } from "./tags";
test("cache helpers produce stable distinct object, slug, list and taxonomy scopes", () => {
  expect(eventTag("example")).toBe("event:example");
  expect(eventSlugTag("forum-a12bc3")).toBe("event-slug:forum-a12bc3");
  expect(eventsListTag()).toBe("events:list");
  expect(organizerTag("example")).toBe("organizer:example");
  expect(taxonomyTag()).toBe("taxonomy");
});
