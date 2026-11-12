import { afterEach, expect, test, vi } from "vitest";

import { getRollbackTarget } from "../../scripts/production-target";

afterEach(() => vi.unstubAllGlobals());
const target = () => getRollbackTarget("https://app.vercel.app", "prj_app", "team_app", "dummy");

test("captures the deployment actually serving the production alias", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        projectId: "prj_app",
        deploymentId: "dpl_serving",
      }),
    ),
  );
  await expect(target()).resolves.toBe("dpl_serving");
});

test("only a missing alias means there is no previous deployment", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  await expect(target()).resolves.toBeUndefined();
});

test.each([401, 403, 500])(
  "refuses to deploy when rollback lookup fails with %i",
  async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(target()).rejects.toThrow("Could not resolve the serving production deployment");
  },
);

test("refuses a production domain belonging to another project", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        projectId: "prj_other",
        deploymentId: "dpl_other",
      }),
    ),
  );
  await expect(target()).rejects.toThrow();
});
