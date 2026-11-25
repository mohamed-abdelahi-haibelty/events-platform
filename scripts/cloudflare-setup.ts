/**
 * Reconcile the Events.mr Cloudflare Free zone before enabling the proxy.
 * Default: report drift. --apply: reconcile rules/settings without changing DNS.
 * --proxy: reconcile rules/settings, then enable proxying on the two Vercel records.
 * --dns-only: emergency bypass, keeping the existing Vercel and Resend records.
 */
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { z } from "zod";

const domain = "events.mr";
const webNames = [domain, `www.${domain}`];
const webHosts = 'http.host in {"events.mr" "www.events.mr"}';
const acme = 'starts_with(http.request.uri.path, "/.well-known/acme-challenge/")';
const immutableAsset = 'starts_with(http.request.uri.path, "/_next/static/")';
const signInPaths =
  'http.request.uri.path in {"/fr/connexion" "/fr/connexion/" "/fr/sign-in" "/fr/sign-in/" "/ar/sign-in" "/ar/sign-in/" "/en/sign-in" "/en/sign-in/"}';
const applicationPaths =
  'http.request.uri.path in {"/fr/devenir-organisateur" "/fr/devenir-organisateur/" "/fr/become-organizer" "/fr/become-organizer/" "/ar/become-organizer" "/ar/become-organizer/" "/en/become-organizer" "/en/become-organizer/"}';
const sponsorPaths = [
  "/fr/evenements/*/sponsoriser",
  "/fr/events/*/sponsor",
  "/ar/events/*/sponsor",
  "/en/events/*/sponsor",
]
  .flatMap((path) => [path, `${path}/`])
  .map((path) => `http.request.uri.path strict wildcard "${path}"`)
  .join(" or ");

const settings: Record<string, unknown> = {
  ssl: "strict",
  min_tls_version: "1.2",
  // A Redirect Rule implements HTTPS with an exception for Vercel renewal.
  always_use_https: "off",
  automatic_https_rewrites: "off",
  browser_cache_ttl: 0,
  rocket_loader: "off",
  email_obfuscation: "off",
  minify: { css: "off", html: "off", js: "off" },
  security_header: {
    strict_transport_security: {
      enabled: true,
      max_age: 31536000,
      include_subdomains: false,
      preload: false,
      nosniff: false,
    },
  },
};

type Rule = {
  ref: string;
  description: string;
  expression: string;
  action: string;
  action_parameters?: Record<string, unknown>;
  ratelimit?: Record<string, unknown>;
};

function rules(secret: string) {
  return {
    http_request_dynamic_redirect: [
      {
        ref: "events_https",
        description: "Redirect Events.mr to HTTPS except ACME",
        expression: `${webHosts} and not ssl and not ${acme}`,
        action: "redirect",
        action_parameters: {
          from_value: {
            target_url: { expression: 'concat("https://events.mr", http.request.uri.path)' },
            status_code: 308,
            preserve_query_string: true,
          },
        },
      },
    ],
    http_request_cache_settings: [
      {
        ref: "events_immutable_assets",
        description: "Cache hashed Next.js assets using origin TTL",
        expression: `${webHosts} and ${immutableAsset}`,
        action: "set_cache_settings",
        action_parameters: {
          cache: true,
          edge_ttl: { mode: "bypass_by_default" },
          browser_ttl: { mode: "respect_origin" },
        },
      },
      {
        ref: "events_bypass_cache",
        description: "Bypass cache for HTML, private paths, APIs and worker updates",
        expression: `${webHosts} and not ${immutableAsset}`,
        action: "set_cache_settings",
        action_parameters: { cache: false },
      },
    ],
    http_config_settings: [
      {
        ref: "events_no_rum",
        description: "Keep Cloudflare RUM beacon injection out of Events.mr",
        // Free zones can inject the RUM lite beacon without a Web Analytics site.
        expression: webHosts,
        action: "set_config",
        action_parameters: { disable_rum: true },
      },
    ],
    http_request_late_transform: [
      {
        ref: "events_origin_proof",
        description: "Authenticate the Events.mr zone to the origin",
        expression: 'http.host eq "events.mr" and ssl',
        action: "rewrite",
        action_parameters: {
          headers: { "x-events-edge": { operation: "set", value: secret } },
        },
      },
    ],
    http_request_firewall_custom: [
      {
        ref: "events_form_abuse",
        description: "Challenge cross-site submissions to sensitive forms",
        expression:
          `http.host eq "${domain}" and http.request.method eq "POST" and not cf.client.bot and ` +
          `any(http.request.headers["sec-fetch-site"][*] eq "cross-site") and ` +
          `(${signInPaths} or ${applicationPaths} or ${sponsorPaths})`,
        action: "managed_challenge",
      },
    ],
    http_ratelimit: [
      {
        ref: "events_code_requests",
        description: "Limit bursts to the localized sign-in routes",
        // Free supports path and verified bot fields only. Next posts the code
        // action back to the form URL. Use a burst ceiling above normal navigation.
        expression: `(${signInPaths}) and not cf.client.bot`,
        action: "block",
        ratelimit: {
          characteristics: ["cf.colo.id", "ip.src"],
          period: 10,
          requests_per_period: 20,
          mitigation_timeout: 10,
        },
      },
    ],
  } satisfies Record<string, Rule[]>;
}

/** Wait until this machine's resolver reaches Cloudflare, so smoke tests see the proxy. */
async function waitForEdge() {
  const deadline = Date.now() + 15 * 60_000;
  for (const name of webNames) {
    for (;;) {
      const response = await fetch(`https://${name}/api/health`, {
        method: "HEAD",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);
      if (response?.headers.get("cf-ray")) break;
      if (Date.now() > deadline)
        throw new Error(`${name} does not reach Cloudflare from this machine yet`);
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
    console.log(`${name}: reached through Cloudflare from this machine`);
  }
}

class CloudflareError extends Error {
  constructor(
    operation: string,
    readonly status: number,
    readonly codes: number[],
  ) {
    super(`Cloudflare ${operation}: HTTP ${status} (codes: ${codes.join(", ") || "none"})`);
  }
}

function cloudflare(token: string) {
  return async function api<T>(path: string, method = "GET", data?: unknown) {
    const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: data === undefined ? null : JSON.stringify(data),
      signal: AbortSignal.timeout(15_000),
    });
    const result = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      errors?: { code: number }[];
      result: T;
    };
    // Provider validation messages may echo rule values, including the origin secret.
    if (!response.ok || !result.success)
      throw new CloudflareError(
        `${method} ${path}`,
        response.status,
        result.errors?.map(({ code }) => code) ?? [],
      );
    return result.result;
  };
}

type Zone = { id: string; status: string; account: { id: string }; plan: { name: string } };
type DnsRecord = { id: string; name: string; type: string; content: string; proxied: boolean };
type Ruleset = {
  id: string;
  name: string;
  phase: string;
  rules: (Rule & { id: string; enabled: boolean })[];
};

const match = (actual: unknown, expected: unknown): boolean => {
  if (Array.isArray(expected))
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((entry, index) => match(actual[index], entry))
    );
  if (expected && typeof expected === "object")
    return (
      Boolean(actual && typeof actual === "object") &&
      Object.entries(expected).every(([key, value]) =>
        match((actual as Record<string, unknown>)[key], value),
      )
    );
  return actual === expected;
};

async function main() {
  const mode = process.argv[2];
  if (process.argv.length > 3 || (mode && !["--apply", "--proxy", "--dns-only"].includes(mode)))
    throw new Error("Usage: pnpm cloudflare:setup [--apply | --proxy | --dns-only]");
  const local = await readFile(".env.local", "utf8").then(parseEnv, () => ({}));
  const env = { ...local, ...process.env };
  const token = z.string().min(1).safeParse(env.CLOUDFLARE_API_TOKEN);
  if (!token.success) throw new Error("Set CLOUDFLARE_API_TOKEN in the operator environment");
  const api = cloudflare(token.data);
  const zones = await api<Zone[]>(`/zones?name=${domain}`);
  if (zones.length !== 1 || zones[0]?.status !== "active") throw new Error("Active zone not found");
  const zone = zones[0];
  const path = `/zones/${zone.id}`;
  const records = await api<DnsRecord[]>(`${path}/dns_records?per_page=100`);
  const webRecords = webNames.map((name, index) => {
    const matches = records.filter((record) => record.name === name);
    const record = matches.find(({ type }) => type === (index === 0 ? "A" : "CNAME"));
    if (!record || matches.length !== 1)
      throw new Error(`Unexpected Vercel DNS records for ${name}`);
    return record;
  });

  async function setProxy(proxied: boolean) {
    for (const record of webRecords) {
      if (record.proxied !== proxied)
        await api(`${path}/dns_records/${record.id}`, "PATCH", { proxied });
      console.log(`${record.name}: ${proxied ? "proxied" : "DNS only"}`);
    }
  }

  if (mode === "--dns-only") {
    await setProxy(false);
    return;
  }

  for (const [name, type] of [
    ["resend._domainkey", "TXT"],
    ["send", "TXT"],
    ["send", "MX"],
    ["rsend", "CNAME"],
    ["_dmarc", "TXT"],
  ]) {
    const record = records.find((row) => row.name === `${name}.${domain}` && row.type === type);
    if (!record || record.proxied)
      throw new Error(`Expected DNS-only mail record ${name} (${type})`);
  }

  const secret = z.string().min(32).max(128).safeParse(env.CLOUDFLARE_ORIGIN_SECRET);
  if (!secret.success) throw new Error("Set CLOUDFLARE_ORIGIN_SECRET in the operator environment");
  const apply = mode === "--apply" || mode === "--proxy";

  async function ensureSetting(name: string, value: unknown) {
    const endpoint = `${path}/settings/${name}`;
    const current = await api<{ value: unknown }>(endpoint);
    if (match(current.value, value)) return;
    if (!apply) throw new Error(`Setting differs: ${name}`);
    await api(endpoint, "PATCH", { value });
  }

  async function ensureRules(phase: string, desired: Rule[]) {
    const endpoint = `${path}/rulesets/phases/${phase}/entrypoint`;
    const current = await api<Ruleset>(endpoint).catch((error: unknown) => {
      if (error instanceof CloudflareError && error.status === 404 && error.codes.includes(10003))
        return undefined;
      throw error;
    });
    if (!current) {
      if (!apply) throw new Error(`Ruleset missing: ${phase}`);
      await api(endpoint, "PUT", { rules: desired });
      return;
    }
    for (const rule of desired) {
      const expected = { ...rule, enabled: true };
      const live = current.rules.find(({ ref }) => ref === rule.ref);
      if (match(live, expected)) continue;
      if (!apply) throw new Error(`Rule differs: ${rule.ref}`);
      const base = `${path}/rulesets/${current.id}/rules`;
      await api(live ? `${base}/${live.id}` : base, live ? "PATCH" : "POST", expected);
    }
  }

  const results = await Promise.allSettled([
    ...Object.entries(settings).map(([name, value]) => ensureSetting(name, value)),
    ...Object.entries(rules(secret.data)).map(([phase, desired]) => ensureRules(phase, desired)),
    (async () => {
      const config = await api<{ fight_mode: boolean; is_robots_txt_managed?: boolean }>(
        `${path}/bot_management`,
      );
      if (config.fight_mode || config.is_robots_txt_managed) {
        if (!apply) throw new Error("Bot Fight Mode and managed robots.txt must be off");
        await api(`${path}/bot_management`, "PUT", {
          fight_mode: false,
          is_robots_txt_managed: false,
        });
      }
    })(),
    (async () => {
      const available = await api<Ruleset[]>(`${path}/rulesets`);
      if (!available.some(({ id }) => id.endsWith("dfb893ba")))
        throw new Error("Cloudflare Free Managed Ruleset was not found");
    })(),
    (async () => {
      const sites = await api<{ ruleset?: { zone_tag?: string; enabled?: boolean } }[] | null>(
        `/accounts/${zone.account.id}/rum/site_info/list`,
      );
      if (sites?.some(({ ruleset }) => ruleset?.zone_tag === zone.id && ruleset.enabled))
        throw new Error("Disable Cloudflare Web Analytics for Events.mr");
    })(),
  ]);
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0) {
    for (const { reason } of failed)
      console.error(reason instanceof Error ? reason.message : "Cloudflare configuration failed");
    process.exitCode = 1;
    return;
  }

  console.log("Edge settings, rules and DNS-only mail records verified.");
  if (mode === "--proxy") {
    await setProxy(true);
    await waitForEdge();
  } else
    for (const record of webRecords)
      console.log(`${record.name}: ${record.proxied ? "proxied" : "DNS only"}`);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Cloudflare setup failed");
  process.exitCode = 1;
});
