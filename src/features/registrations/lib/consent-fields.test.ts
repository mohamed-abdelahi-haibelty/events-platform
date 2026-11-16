import { describe, expect, it } from "vitest";

import { buildConsentFieldList, missingProfileFields } from "./consent-fields";
import type { EventQuestion, ProfileField } from "./questions";

let n = 0;
const profile = (profileField: ProfileField): EventQuestion => ({
  id: `p${(n += 1)}`,
  kind: "profile",
  profileField,
});
const custom: EventQuestion = {
  id: "q1",
  kind: "short_text",
  label: { fr: "Niveau" },
  helpText: {},
  options: [],
  isRequired: true,
  archived: false,
};

describe("buildConsentFieldList", () => {
  it("always lists the names, first, even with no question", () => {
    expect(buildConsentFieldList([])).toEqual(["first_name", "last_name"]);
    expect(buildConsentFieldList([custom])).toEqual(["first_name", "last_name"]);
  });

  it("adds only the selected profile fields, in a stable order", () => {
    const list = [profile("birth_date"), custom, profile("email")];
    expect(buildConsentFieldList(list)).toEqual(["first_name", "last_name", "email", "birth_date"]);
    expect(buildConsentFieldList([...list].reverse())).toEqual(buildConsentFieldList(list));
    expect(
      buildConsentFieldList([
        profile("city"),
        profile("phone"),
        profile("email"),
        profile("birth_date"),
      ]),
    ).toEqual(["first_name", "last_name", "email", "phone", "city", "birth_date"]);
  });

  it("lists a field once even if it was stored twice", () => {
    expect(buildConsentFieldList([profile("phone"), profile("phone")])).toEqual([
      "first_name",
      "last_name",
      "phone",
    ]);
  });
});

describe("missingProfileFields", () => {
  const complete = {
    email: "a@example.test",
    phone: "+22236000000",
    cityId: "city",
    birthDate: "2001-02-03",
  };
  const asked = [profile("phone"), profile("city"), profile("birth_date"), custom];

  it("is empty when the profile holds every requested field", () => {
    expect(missingProfileFields(complete, asked)).toEqual([]);
  });

  it("lists requested fields that are empty, in consent order", () => {
    expect(
      missingProfileFields({ ...complete, birthDate: null, phone: " ", cityId: null }, asked),
    ).toEqual(["phone", "city", "birth_date"]);
  });

  it("ignores empty fields the event does not ask for", () => {
    expect(missingProfileFields({ ...complete, phone: null }, [profile("city")])).toEqual([]);
  });
});
