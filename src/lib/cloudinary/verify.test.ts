import { describe, expect, test, vi } from "vitest";

import type { CloudinaryAsset } from "./admin";
import { verifyUpload } from "./verify";

const asset = (overrides: Partial<CloudinaryAsset> = {}): CloudinaryAsset => ({
  public_id: "prod/event_cover/abc",
  asset_folder: "prod/event_cover",
  resource_type: "image",
  type: "upload",
  format: "jpg",
  bytes: 200_000,
  width: 1600,
  height: 900,
  created_at: "2026-11-14T10:00:00Z",
  ...overrides,
});

function deps(found: CloudinaryAsset | null = asset()) {
  return { appEnv: "production" as const, getAsset: vi.fn(async () => found) };
}

describe("verifyUpload (saving a public ID)", () => {
  test("accepts an asset of this environment, kind and folder", async () => {
    const d = deps();
    expect(await verifyUpload("event_cover", "prod/event_cover/abc", d)).toEqual({
      ok: true,
      value: {
        publicId: "prod/event_cover/abc",
        format: "jpg",
        bytes: 200_000,
        width: 1600,
        height: 900,
      },
    });
    expect(d.getAsset).toHaveBeenCalledWith("prod/event_cover/abc", "upload");
  });

  test("card artwork keeps its exact print size (no edge limit) and reports its metadata", async () => {
    const d = deps(
      asset({
        public_id: "prod/card_artwork/abc",
        asset_folder: "prod/card_artwork",
        format: "png",
        width: 1311,
        height: 1819,
      }),
    );
    expect(await verifyUpload("card_artwork", "prod/card_artwork/abc", d)).toMatchObject({
      ok: true,
      value: { width: 1311, height: 1819, format: "png" },
    });
  });

  test.each([
    ["preview/event_cover/abc", "another environment"],
    ["dev/event_cover/abc", "the development folder"],
    ["prod/organizer_logo/abc", "another kind's folder"],
    ["prod/private_document/abc", "the private folder"],
  ])("refuses %s (%s) without calling Cloudinary", async (publicId) => {
    const d = deps();
    expect(await verifyUpload("event_cover", publicId, d)).toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(d.getAsset).not.toHaveBeenCalled();
  });

  test.each(["samples/dog", "prod/event_cover/../x", "prod/event_cover/a/b", "", 42, null])(
    "refuses malformed %j",
    async (publicId) => {
      expect(await verifyUpload("event_cover", publicId, deps())).toEqual({
        ok: false,
        code: "VALIDATION_FAILED",
      });
    },
  );

  test("refuses an asset that does not exist", async () => {
    expect(await verifyUpload("event_cover", "prod/event_cover/abc", deps(null))).toEqual({
      ok: false,
      code: "NOT_FOUND",
    });
  });

  test("refuses an asset moved to another folder after upload", async () => {
    const d = deps(asset({ asset_folder: "preview/event_cover" }));
    expect(await verifyUpload("event_cover", "prod/event_cover/abc", d)).toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
  });

  test.each([
    [{ format: "gif" }],
    [{ format: "pdf" }],
    [{ type: "authenticated" }],
    [{ resource_type: "raw" }],
  ])("refuses the wrong type %j", async (overrides) => {
    expect(
      await verifyUpload("event_cover", "prod/event_cover/abc", deps(asset(overrides))),
    ).toEqual({
      ok: false,
      code: "FILE_TYPE_NOT_ALLOWED",
    });
  });

  test.each([[{ bytes: 5 * 1024 * 1024 + 1 }], [{ width: 2400 }], [{ height: 1601 }]])(
    "refuses an oversized asset %j",
    async (overrides) => {
      expect(
        await verifyUpload("event_cover", "prod/event_cover/abc", deps(asset(overrides))),
      ).toEqual({
        ok: false,
        code: "FILE_TOO_LARGE",
      });
    },
  );

  test("private documents must be authenticated and may be PDF", async () => {
    const d = deps(
      asset({
        public_id: "prod/private_document/doc",
        asset_folder: "prod/private_document",
        type: "authenticated",
        format: "pdf",
        width: 3000,
      }),
    );
    expect((await verifyUpload("private_document", "prod/private_document/doc", d)).ok).toBe(true);
    expect(d.getAsset).toHaveBeenCalledWith("prod/private_document/doc", "authenticated");
  });
});
