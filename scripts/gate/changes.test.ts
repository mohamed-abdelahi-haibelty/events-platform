import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { changedFiles, selectTests } from "./changes";

describe("changedFiles", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-changes-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], {
      cwd: dir,
      stdio: "ignore",
    });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reports committed, staged, unstaged, untracked and deleted files since main", () => {
    git("init", "-q", "-b", "main");
    for (const file of ["kept.ts", "edited.ts", "deleted.ts"]) writeFileSync(join(dir, file), "1");
    git("add", ".");
    git("commit", "-qm", "base");
    git("switch", "-qc", "topic");
    writeFileSync(join(dir, "committed.ts"), "1");
    git("add", ".");
    git("commit", "-qm", "work");
    writeFileSync(join(dir, "staged.ts"), "1");
    git("add", "staged.ts");
    writeFileSync(join(dir, "edited.ts"), "2");
    writeFileSync(join(dir, "untracked.ts"), "1");
    rmSync(join(dir, "deleted.ts"));
    expect(changedFiles(dir)).toEqual([
      "committed.ts",
      "deleted.ts",
      "edited.ts",
      "staged.ts",
      "untracked.ts",
    ]);
  });

  it("returns null without a main branch to compare with", () => {
    git("branch", "-qm", "main", "trunk");
    expect(changedFiles(dir)).toBeNull();
  });
});

describe("selectTests", () => {
  const exists = (file: string) => !file.includes("deleted");

  it("runs everything when the change set is unknown", () => {
    expect(selectTests(null, exists).mode).toBe("all");
  });

  it("runs everything for files the import graph cannot see", () => {
    for (const file of [
      "package.json",
      "pnpm-lock.yaml",
      "vitest.config.mts",
      "tsconfig.json",
      "tests/setup-integration.ts",
      "src/db/migrations/0042_x.sql",
    ]) {
      expect(selectTests(["src/a.ts", file], exists).mode, file).toBe("all");
    }
  });

  it("runs everything when a code file was deleted", () => {
    expect(selectTests(["src/deleted.ts"], exists).mode).toBe("all");
  });

  it("selects tests related to changed code and message files", () => {
    expect(selectTests(["src/a.ts", "src/messages/fr.json", "docs/a.md"], exists)).toEqual({
      mode: "related",
      files: ["src/a.ts", "src/messages/fr.json"],
    });
  });

  it("selects nothing for documentation-only changes", () => {
    expect(selectTests(["docs/a.md", "README.md"], exists).mode).toBe("none");
  });
});
