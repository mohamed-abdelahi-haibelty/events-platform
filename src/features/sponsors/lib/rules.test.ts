import { describe, expect, test } from "vitest";

import { acceptsSponsorInquiries, inquiryRecipient } from "./rules";

const open = {
  status: "published" as const,
  seekingSponsors: true,
  organizerId: "org",
  organizerStatus: "approved" as const,
};

describe("acceptsSponsorInquiries", () => {
  test("a published event seeking sponsors accepts inquiries", () => {
    expect(acceptsSponsorInquiries(open)).toBe(true);
    expect(acceptsSponsorInquiries({ ...open, organizerId: null, organizerStatus: null })).toBe(
      true,
    );
  });

  test("not seeking sponsors, not published, cancelled or hidden organizer: refused", () => {
    expect(acceptsSponsorInquiries({ ...open, seekingSponsors: false })).toBe(false);
    for (const status of ["draft", "submitted", "rejected", "cancelled", "archived"] as const)
      expect(acceptsSponsorInquiries({ ...open, status })).toBe(false);
    for (const organizerStatus of ["pending", "rejected", "suspended", null] as const)
      expect(acceptsSponsorInquiries({ ...open, organizerStatus })).toBe(false);
  });
});

describe("inquiryRecipient", () => {
  const contacts = {
    sponsorContactEmail: "sponsors@org.example",
    organizerContactEmail: "contact@org.example",
    ownerEmail: "owner@org.example",
    agencyEmail: "agence@hec.example",
  };

  test("an organizer's event: its sponsor contact, else the organizer's contact, else the owner", () => {
    expect(inquiryRecipient({ organizerId: "org", ...contacts })).toBe("sponsors@org.example");
    expect(inquiryRecipient({ organizerId: "org", ...contacts, sponsorContactEmail: " " })).toBe(
      "contact@org.example",
    );
    expect(
      inquiryRecipient({
        organizerId: "org",
        ...contacts,
        sponsorContactEmail: null,
        organizerContactEmail: null,
      }),
    ).toBe("owner@org.example");
  });

  test("an event added by the platform goes to the agency, whatever its sponsor contact", () => {
    expect(inquiryRecipient({ organizerId: null, ...contacts })).toBe("agence@hec.example");
    expect(inquiryRecipient({ organizerId: null, ...contacts, agencyEmail: null })).toBeNull();
  });
});
