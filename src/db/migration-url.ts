import { z } from "zod";

export function getMigrationUrl(): string {
  const result = z
    .url({ protocol: /^postgres(ql)?$/ })
    .safeParse(process.env.DATABASE_URL_UNPOOLED);
  if (!result.success) throw new Error("DATABASE_URL_UNPOOLED must be a direct Postgres URL.");
  if (new URL(result.data).hostname.includes("-pooler")) {
    throw new Error("DATABASE_URL_UNPOOLED must use a direct connection, without -pooler.");
  }
  return result.data;
}
