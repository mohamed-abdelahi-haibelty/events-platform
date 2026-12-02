import { existsSync } from "node:fs";

// Imported first: the app modules read their environment when they load.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
process.env.APP_ENV = "test";
process.env.E2E_TEST_MODE = "1";
process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
