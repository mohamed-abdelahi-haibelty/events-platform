import { describe, expect, it } from "vitest";

import { AppError } from "./app-error";
import { errorResponse, toHttpError } from "./http";

describe("HTTP mapping", () => {
  it("answers an expected failure with its status and { error: { code, message } }", async () => {
    const response = errorResponse("EVENT_FULL", "Cet événement est complet.");

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: { code: "EVENT_FULL", message: "Cet événement est complet." },
    });
  });

  it("adds a Retry-After header when rate limited", () => {
    const response = errorResponse("RATE_LIMITED", "Trop de tentatives.", {
      retryAfterSeconds: 60,
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
  });

  it("converts an AppError to its own code", () => {
    expect(toHttpError(new AppError("ALREADY_REGISTERED"))).toEqual({
      code: "ALREADY_REGISTERED",
      status: 409,
      expected: true,
    });
  });

  it("turns anything else into UNEXPECTED, keeping none of its details", () => {
    const converted = toHttpError(new Error("duplicate key value violates constraint users_email"));

    expect(converted).toEqual({ code: "UNEXPECTED", status: 500, expected: false });
    expect(JSON.stringify(converted)).not.toContain("users_email");
  });
});
