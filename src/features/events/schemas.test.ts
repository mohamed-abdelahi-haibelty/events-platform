import { describe, expect, it } from "vitest";

import { fieldMessages } from "@/lib/errors/validation";

import { createEventSchema } from "./schemas";

describe("createEventSchema", () => {
  it("asks to choose a date and a time when they are missing", () => {
    const result = createEventSchema.safeParse({
      step: "create",
      organizerId: "6b0f1c5e-8c3a-4d2e-9f1a-2b3c4d5e6f70",
      contentLocale: "fr",
      title: "Forum",
      startDate: "",
      startTime: "",
      endDate: "",
      endTime: "",
      timezone: "Africa/Nouakchott",
    });
    if (result.success) throw new Error("expected missing dates to be refused");
    const messages = fieldMessages(result.error);
    expect(messages.startDate?.key).toBe("chooseDate");
    expect(messages.startTime?.key).toBe("chooseTime");
    expect(messages.endDate?.key).toBe("chooseDate");
    expect(messages.endTime?.key).toBe("chooseTime");
  });
});
