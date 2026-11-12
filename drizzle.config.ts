import "./src/db/load-env";

import { defineConfig } from "drizzle-kit";

import { getMigrationUrl } from "./src/db/migration-url";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/*.ts",
  out: "./src/db/migrations",
  dbCredentials: { url: getMigrationUrl() },
  strict: true,
  verbose: false,
});
