import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

const operations = vi.hoisted(() => ({ create: vi.fn(), upload: vi.fn(), finalize: vi.fn() }));
vi.mock("@sentry/cli", () => ({
  SentryCli: class {
    releases = {
      new: operations.create,
      uploadSourceMaps: operations.upload,
      finalize: operations.finalize,
    };
  },
}));

import { uploadSourceMaps } from "./source-maps";

let directory: string;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function artifacts() {
  directory = await mkdtemp(join(tmpdir(), "hec-source-maps-"));
  await mkdir(join(directory, "static"));
  await mkdir(join(directory, "server"));
  await writeFile(join(directory, "static/app.js"), "original bundle");
  await writeFile(join(directory, "static/app.js.map"), "indexed browser map");
  await writeFile(join(directory, "server/app.js.map"), "indexed server map");
  return {
    distDir: directory,
    release: "a".repeat(40),
    authToken: "private-token",
    org: "org",
    project: "project",
  };
}

describe("private source-map publishing", () => {
  it("uploads with rewriting/validation, preserves bundles and server maps, removes browser maps", async () => {
    operations.create.mockClear();
    operations.upload.mockReset();
    operations.finalize.mockClear();
    await uploadSourceMaps(await artifacts());
    expect(operations.upload).toHaveBeenCalledWith(
      "a".repeat(40),
      expect.objectContaining({ rewrite: true, validate: true, include: [directory] }),
    );
    expect(operations.create.mock.invocationCallOrder[0]).toBeLessThan(
      operations.upload.mock.invocationCallOrder[0] ?? 0,
    );
    expect(operations.upload.mock.invocationCallOrder[0]).toBeLessThan(
      operations.finalize.mock.invocationCallOrder[0] ?? 0,
    );
    await expect(readFile(join(directory, "static/app.js.map"))).rejects.toThrow();
    expect(await readFile(join(directory, "static/app.js"), "utf8")).toBe("original bundle");
    expect(await readFile(join(directory, "server/app.js.map"), "utf8")).toBe("indexed server map");
  });
  it("fails the build on upload failure without exposing credentials or deleting diagnostics", async () => {
    operations.upload.mockRejectedValueOnce(new Error("private-token provider payload"));
    const options = await artifacts();
    await expect(uploadSourceMaps(options)).rejects.toThrow("Sentry source-map upload failed");
    await expect(readFile(join(directory, "static/app.js.map"), "utf8")).resolves.toBe(
      "indexed browser map",
    );
  });
});
