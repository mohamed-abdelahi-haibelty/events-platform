import { describe, expect, it } from "vitest";

import { chooseRollbackTarget, parseDeployments, type Deployment } from "./rollback-target";

const NEW = "b".repeat(40);
const OLD = "a".repeat(40);
const OLDER = "9".repeat(40);

function deployment(id: string, commit: string, createdAt: number, state = "READY"): Deployment {
  return { id, url: `${id}.vercel.app`, state, createdAt, meta: { githubCommitSha: commit } };
}

const LIST = [
  deployment("dpl_new", NEW, 300),
  deployment("dpl_failed", OLD, 250, "ERROR"),
  deployment("dpl_old", OLD, 200),
  deployment("dpl_older", OLDER, 100),
];

describe("chooseRollbackTarget", () => {
  it("returns to the deployment that served before the merge", () => {
    expect(
      chooseRollbackTarget({
        commit: NEW,
        serving: { id: "dpl_older", commit: OLDER },
        deployments: LIST,
      }),
    ).toBe("dpl_older");
  });

  it("when the new commit already served at the start, takes the newest ready other commit", () => {
    expect(
      chooseRollbackTarget({
        commit: NEW,
        serving: { id: "dpl_new", commit: NEW },
        deployments: LIST,
      }),
    ).toBe("dpl_old");
  });

  it("skips failed deployments and deployments of the same commit", () => {
    expect(chooseRollbackTarget({ commit: NEW, serving: null, deployments: LIST })).toBe("dpl_old");
    expect(
      chooseRollbackTarget({
        commit: NEW,
        serving: null,
        deployments: [deployment("dpl_new", NEW, 1)],
      }),
    ).toBeNull();
  });

  it("does not trust a serving deployment whose commit is unknown", () => {
    expect(
      chooseRollbackTarget({
        commit: NEW,
        serving: { id: "dpl_mystery", commit: undefined },
        deployments: LIST,
      }),
    ).toBe("dpl_old");
  });
});

describe("parseDeployments", () => {
  it("reads the CLI's JSON and ignores entries it cannot use", () => {
    const json = JSON.stringify({
      deployments: [
        {
          id: "dpl_1",
          url: "one.vercel.app",
          state: "READY",
          createdAt: 1,
          meta: { githubCommitSha: OLD },
        },
        { url: "missing-id.vercel.app" },
      ],
      pagination: {},
    });
    expect(parseDeployments(json).map((entry) => entry.id)).toEqual(["dpl_1"]);
  });
});
