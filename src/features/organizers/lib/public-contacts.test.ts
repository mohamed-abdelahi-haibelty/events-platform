import { expect, test } from "vitest";

import { publicContacts } from "./public-contacts";

const none = { websiteUrl: null, contactEmail: null, contactPhone: null };

test("phone first, then email, then website: every channel the organizer gave", () => {
  expect(
    publicContacts({
      websiteUrl: "https://example.mr",
      contactEmail: "contact@example.mr",
      contactPhone: "+222 22 33 44 55",
    }),
  ).toEqual([
    { kind: "phone", href: "tel:+22222334455" },
    { kind: "email", href: "mailto:contact@example.mr" },
    { kind: "website", href: "https://example.mr" },
  ]);
});

test("an email no longer hides the phone number", () => {
  expect(
    publicContacts({ ...none, contactEmail: "a@b.mr", contactPhone: "22 33 44 55" }).map(
      (contact) => contact.kind,
    ),
  ).toEqual(["phone", "email"]);
});

test("blank values and non-https websites are left out", () => {
  expect(publicContacts(none)).toEqual([]);
  expect(publicContacts({ websiteUrl: "  ", contactEmail: " ", contactPhone: "" })).toEqual([]);
  expect(publicContacts({ ...none, websiteUrl: "http://example.mr" })).toEqual([]);
  expect(publicContacts({ ...none, websiteUrl: "not a url" })).toEqual([]);
});

test("a phone number with no digit is left out; values are trimmed", () => {
  expect(publicContacts({ ...none, contactPhone: "—" })).toEqual([]);
  expect(publicContacts({ ...none, contactEmail: " a@b.mr " })).toEqual([
    { kind: "email", href: "mailto:a@b.mr" },
  ]);
});
