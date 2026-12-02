import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

import type { BrowserContext } from "@playwright/test";

import { createAuth } from "../../src/lib/auth/create-auth";
import type { VisualDatabase } from "./database";

export const BASE_URL = "http://localhost:3000";

/**
 * Serves the existing production build (the gate's test build) against the visual
 * database, in test mode. Port 3000 must be free: never run it beside the browser tests.
 */
export async function startServer(databaseUrl: string, secret: string) {
  if (!existsSync(".next/BUILD_ID"))
    throw new Error("No production build: run `APP_ENV=test DATABASE_URL= pnpm build` first.");
  if (await reachable()) throw new Error(`${BASE_URL} is already in use; stop that server first.`);
  const child = spawn("pnpm", ["start", "--hostname", "localhost"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env,
      APP_ENV: "test",
      E2E_TEST_MODE: "1",
      DATABASE_URL: databaseUrl,
      DATABASE_URL_UNPOOLED: databaseUrl,
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: BASE_URL,
    },
  });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await reachable()) return child;
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  child.kill("SIGTERM");
  throw new Error("The production server did not start.");
}

async function reachable() {
  try {
    return (await fetch(`${BASE_URL}/api/health`)).ok;
  } catch {
    return false;
  }
}

export function stopServer(child: ChildProcess) {
  child.kill("SIGTERM");
}

export const newSecret = () => randomBytes(48).toString("base64url");

/** Signs a fixture account in through the email-code flow and stores its cookies. */
export async function signIn(
  db: VisualDatabase,
  secret: string,
  email: string,
  context: BrowserContext,
) {
  let code = "";
  const auth = createAuth(db, {
    secret,
    baseURL: BASE_URL,
    sendCode: async (_to, value) => {
      code = value;
    },
  });
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  const response = await auth.api.signInEmailOTP({
    body: { email, otp: code },
    headers: new Headers({ "x-auth-locale": "fr" }),
    asResponse: true,
  });
  if (!response.ok) throw new Error(`Fixture sign-in failed for ${email}`);
  await context.addCookies(
    response.headers.getSetCookie().map((header) => {
      const pair = header.split(";")[0] ?? "";
      const at = pair.indexOf("=");
      return {
        name: pair.slice(0, at),
        value: pair.slice(at + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax" as const,
      };
    }),
  );
}
