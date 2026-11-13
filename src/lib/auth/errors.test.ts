import { APIError } from "better-auth/api";
import { expect, test } from "vitest";
import { authFailure } from "./errors";

test.each([
  ["OTP_EXPIRED", "CODE_EXPIRED"],
  ["INVALID_OTP", "CODE_INVALID"],
  ["TOO_MANY_ATTEMPTS", "CODE_INVALID"],
  ["BANNED_USER", "ACCOUNT_SUSPENDED"],
  ["EMAIL_DELAYED", "EMAIL_DELAYED"],
])("%s is returned as %s without the provider message", (code, expected) => {
  expect(authFailure(new APIError("BAD_REQUEST", { code, message: "private details" }))).toEqual({
    ok: false,
    code: expected,
  });
});
test("unexpected errors reach the reporting boundary", () => {
  expect(() => authFailure(new Error("database failed"))).toThrow();
});
