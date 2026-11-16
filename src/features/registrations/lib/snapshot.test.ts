import { describe, expect, test } from "vitest";

import { buildSharedProfile, type SnapshotProfile } from "./snapshot";

const profile: SnapshotProfile = {
  firstName: "Aïcha",
  lastName: "Mint Ahmed",
  email: "aicha@example.test",
  phone: "+22236000000",
  cityId: "0190b000-0000-7000-8000-00000000c171",
  birthDate: "2003-04-05",
};

describe("buildSharedProfile", () => {
  test("names only when the event asks for nothing else", () => {
    expect(buildSharedProfile(profile, ["first_name", "last_name"])).toEqual({
      first_name: "Aïcha",
      last_name: "Mint Ahmed",
    });
  });

  test("contains exactly the consented fields, and nothing else", () => {
    expect(buildSharedProfile(profile, ["first_name", "last_name", "phone", "city"])).toEqual({
      first_name: "Aïcha",
      last_name: "Mint Ahmed",
      phone: "+22236000000",
      city: "0190b000-0000-7000-8000-00000000c171",
    });
    expect(buildSharedProfile(profile, ["first_name", "last_name", "email", "birth_date"])).toEqual(
      {
        first_name: "Aïcha",
        last_name: "Mint Ahmed",
        email: "aicha@example.test",
        birth_date: "2003-04-05",
      },
    );
  });

  test("names are always shared, even if a list leaves them out", () => {
    expect(buildSharedProfile(profile, ["email"])).toEqual({
      first_name: "Aïcha",
      last_name: "Mint Ahmed",
      email: "aicha@example.test",
    });
  });

  test("trims stored values", () => {
    expect(
      buildSharedProfile({ ...profile, firstName: "  Aïcha ", phone: " +22236000000 " }, [
        "first_name",
        "last_name",
        "phone",
      ]),
    ).toEqual({ first_name: "Aïcha", last_name: "Mint Ahmed", phone: "+22236000000" });
  });

  test("refuses to snapshot a consented field the profile does not hold", () => {
    expect(() => buildSharedProfile({ ...profile, phone: null }, ["phone"])).toThrow();
    expect(() => buildSharedProfile({ ...profile, cityId: " " }, ["city"])).toThrow();
    expect(() => buildSharedProfile({ ...profile, lastName: null }, [])).toThrow();
  });
});
