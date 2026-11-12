import { z } from "zod";

const operationsSchema = z.array(
  z.object({
    branch_id: z.string().nullish(),
    action: z.string(),
    status: z.string(),
  }),
);

/** Creating a branch returns before Neon finishes applying its source schema. */
export async function waitForSchemaClone(
  neon: (args: string[]) => Promise<string>,
  branchId: string,
) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const operations = operationsSchema.parse(JSON.parse(await neon(["operations", "list"])));
    const copy = operations.find(
      (item) => item.branch_id === branchId && item.action === "apply_schema_from_branch",
    );
    if (copy?.status === "finished") return;
    if (copy?.status === "failed") throw new Error("Neon schema copy failed.");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("Timed out waiting for the Neon schema copy.");
}
