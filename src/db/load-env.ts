import { existsSync } from "node:fs";

// Match the local convention without overriding shell-injected deployment values.
for (const path of [".env.local", ".env"]) {
  if (existsSync(path)) process.loadEnvFile(path);
}
