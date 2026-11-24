import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";

import { MEDIA_KINDS } from "./media";
import { signedPrivateUrl, signParams, signUpload } from "./signature";

const credentials = { cloudName: "demo", apiKey: "123", apiSecret: "secret" };
const now = new Date("2026-11-14T10:00:00Z");

describe("signUpload", () => {
  test.each([
    ["production", "event_cover", "prod/event_cover"],
    ["preview", "organizer_logo", "preview/organizer_logo"],
    ["development", "card_artwork", "dev/card_artwork"],
    ["test", "private_document", "dev/private_document"],
  ] as const)("%s %s is bound to its folder and preset", (appEnv, kind, folder) => {
    const result = signUpload(kind, { appEnv, credentials, now, userId: "fixture" });
    if (!result.ok) throw new Error("expected a signature");
    expect(result.value.params).toEqual({
      asset_folder: folder,
      public_id: expect.stringMatching(/^v1-[a-f0-9]{32}-[a-f0-9]{32}$/),
      overwrite: "false",
      timestamp: 1794650400,
      upload_preset: kind,
    });
    expect(result.value.signature).toBe(signParams(result.value.params, "secret"));
    expect(result.value.uploadUrl).toBe("https://api.cloudinary.com/v1_1/demo/image/upload");
    expect(result.value.apiKey).toBe("123");
  });

  test("every kind has a distinct preset and folder", () => {
    const signed = MEDIA_KINDS.map((kind) => {
      const result = signUpload(kind, {
        appEnv: "production",
        credentials,
        now,
        userId: "fixture",
      });
      if (!result.ok) throw new Error("expected a signature");
      return result.value.params;
    });
    expect(new Set(signed.map((p) => p.upload_preset)).size).toBe(MEDIA_KINDS.length);
    expect(new Set(signed.map((p) => p.asset_folder)).size).toBe(MEDIA_KINDS.length);
  });

  test.each(["avatar", "", "event_cover/../prod", "EVENT_COVER", null, 3])(
    "unknown kind %j is rejected",
    (kind) => {
      expect(
        signUpload(kind, { appEnv: "production", credentials, now, userId: "fixture" }),
      ).toEqual({
        ok: false,
        code: "VALIDATION_FAILED",
      });
    },
  );
});

test("signParams follows Cloudinary's sorted SHA-1 scheme and ignores empty values", () => {
  const expected = createHash("sha1").update("a=1&b=two&c=3secret").digest("hex");
  expect(signParams({ c: 3, a: 1, b: "two", d: "" }, "secret")).toBe(expected);
});

describe("signedPrivateUrl", () => {
  test("is a signed, expiring download URL for an authenticated asset", () => {
    const url = new URL(
      signedPrivateUrl("prod/private_document/abc", "pdf", 300, { credentials, now }),
    );
    expect(url.origin + url.pathname).toBe("https://api.cloudinary.com/v1_1/demo/image/download");
    const params = Object.fromEntries(url.searchParams);
    expect(params).toMatchObject({
      public_id: "prod/private_document/abc",
      type: "authenticated",
      format: "pdf",
      expires_at: "1794650700",
      timestamp: "1794650400",
      api_key: "123",
    });
    const signed = Object.fromEntries(
      Object.entries(params).filter(([key]) => key !== "api_key" && key !== "signature"),
    );
    expect(params.signature).toBe(signParams(signed, "secret"));
  });

  test("never issues a link longer than the configured maximum", () => {
    const url = new URL(
      signedPrivateUrl("prod/private_document/abc", "pdf", 86_400, { credentials, now }),
    );
    expect(Number(url.searchParams.get("expires_at")) - 1794650400).toBe(600);
  });

  test.each(["prod/event_cover/abc", "dev/private_document/abc", "prod/private_document/../x"])(
    "refuses %s in production",
    (publicId) => {
      expect(() =>
        signedPrivateUrl(publicId, "pdf", 60, { credentials, now, appEnv: "production" }),
      ).toThrow();
    },
  );
});

test("two signatures for the same uploader allocate distinct immutable asset names", () => {
  const input = { appEnv: "production", credentials, now, userId: "fixture-uploader" } as const;
  const first = signUpload("private_document", input);
  const second = signUpload("private_document", input);
  if (!first.ok || !second.ok) throw new Error("expected signatures");
  expect(first.value.params).toMatchObject({ public_id: expect.any(String), overwrite: "false" });
  expect(first.value.params).not.toEqual(second.value.params);
});
