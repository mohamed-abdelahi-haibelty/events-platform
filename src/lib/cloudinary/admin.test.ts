import { afterEach, describe, expect, test, vi } from "vitest";

import { listAssetFolder } from "./admin";

const credentials = { cloudName: "demo", apiKey: "key", apiSecret: "secret" };
const resource = {
  public_id: "prod/event_cover/abc",
  asset_folder: "prod/event_cover",
  resource_type: "image",
  type: "upload",
  format: "jpg",
  bytes: 200_000,
  width: 1600,
  height: 900,
  created_at: "2026-11-14T10:00:00Z",
};

function respond(body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listAssetFolder", () => {
  test("reads a last page, where Cloudinary sends next_cursor: null", async () => {
    respond({ resources: [resource], next_cursor: null });
    const page = await listAssetFolder(credentials, "prod/event_cover", { maxResults: 100 });
    expect(page.resources.map((entry) => entry.public_id)).toEqual(["prod/event_cover/abc"]);
    expect(page.next_cursor).toBeUndefined();
  });

  test("returns the cursor of a page that has more", async () => {
    respond({ resources: [], next_cursor: "next" });
    const page = await listAssetFolder(credentials, "prod/event_cover", { maxResults: 100 });
    expect(page.next_cursor).toBe("next");
  });

  test("accepts null optional asset fields", async () => {
    respond({ resources: [{ ...resource, width: null, height: null, asset_folder: null }] });
    const page = await listAssetFolder(credentials, "prod/event_cover", { maxResults: 100 });
    expect(page.resources[0]?.width).toBeUndefined();
    expect(page.next_cursor).toBeUndefined();
  });
});
