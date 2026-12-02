/**
 * Compares desktop pages with their approved mockups (a development aid, not a gate):
 *
 *   pnpm visual:compare -- <screen…> | --area=<area> | --all  [--rtl] [--responsive]
 *
 * For each screen it renders the mockup HTML and the real page at the reference width,
 * then writes to tests/visual/.out/<screen>/ the two screenshots, a pixel diff and
 * report.json (geometry and computed-style deltas), and rebuilds .out/index.html.
 * `--rtl` renders the Arabic page against the mirrored French mockup. `--responsive`
 * also saves the page at 390 and 834 px and diffs them with
 * .out/responsive-baseline/ (created by `--save-baseline`).
 *
 * Needs the production test build (`APP_ENV=test DATABASE_URL= pnpm build`), the
 * Docker test Postgres, a free port 3000 and the mockup export (VISUAL_MOCKUPS_DIR).
 */
import "./env";

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { type Browser, type BrowserContext, chromium, type Page } from "@playwright/test";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

import { recreateVisualDatabase } from "./database";
import { seedVisualFixtures, VISUAL_IMAGES, type VisualRefs } from "./fixtures";
import { compareMeasurements, largestDelta, mirror, type Pair } from "./match";
import { collectElements, type Measured } from "./measure";
import { type ScreenReport, writeIndex } from "./report";
import { addressOf, type Role, type Screen, SCREENS } from "./screens";
import { BASE_URL, newSecret, signIn, startServer, stopServer } from "./server";

const MOCKUPS = resolve(process.env.VISUAL_MOCKUPS_DIR ?? "design/screens");
const OUT = resolve("tests/visual/.out");
const RESPONSIVE_WIDTHS = [390, 834] as const;
const WORKERS = 2;

const args = process.argv.slice(2).filter((a) => a !== "--");
const flag = (name: string) => args.includes(`--${name}`);
const area = args.find((a) => a.startsWith("--area="))?.slice(7);
const names = args.filter((a) => !a.startsWith("--"));
const rtl = flag("rtl");

const selected = SCREENS.filter(
  (s) => flag("all") || (area ? s.area === area : names.some((n) => s.name.includes(n))),
);

// tsx keeps function names with a helper that the page does not have.
const NAME_SHIM = "window.__name = (target) => target;";

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(path));
}

/** Diffs two screenshots of the same width, padding the shorter one; returns the % changed. */
function diffImages(a: PNG, b: PNG, out: string) {
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const pad = (image: PNG) => {
    const canvas = new PNG({ width, height });
    canvas.data.fill(255);
    PNG.bitblt(image, canvas, 0, 0, image.width, image.height, 0, 0);
    return canvas;
  };
  const diff = new PNG({ width, height });
  const changed = pixelmatch(pad(a).data, pad(b).data, diff.data, width, height, {
    threshold: 0.1,
  });
  writeFileSync(out, PNG.sync.write(diff));
  return (changed / (width * height)) * 100;
}

function flipHorizontally(image: PNG) {
  const out = new PNG({ width: image.width, height: image.height });
  for (let y = 0; y < image.height; y += 1)
    for (let x = 0; x < image.width; x += 1) {
      const from = (y * image.width + x) * 4;
      const to = (y * image.width + (image.width - 1 - x)) * 4;
      image.data.copy(out.data, to, from, from + 4);
    }
  return out;
}

async function measureMockup(browser: Browser, screen: Screen, dir: string) {
  const file = join(MOCKUPS, `${screen.name}.html`);
  if (!existsSync(file)) throw new Error(`Mockup not found: ${file}`);
  const context = await browser.newContext({
    viewport: { width: screen.width, height: 900 },
    reducedMotion: "reduce",
  });
  await context.addInitScript(NAME_SHIM);
  const page = await context.newPage();
  await page.goto(pathToFileURL(file).href);
  await settle(page);
  const elements = await page.evaluate(collectElements, "body > div");
  await page.screenshot({ path: join(dir, "mockup.png"), fullPage: true });
  await context.close();
  return elements;
}

type Session = (context: BrowserContext, role: Role) => Promise<void>;

async function routeImages(context: BrowserContext) {
  await context.route("https://res.cloudinary.com/**", async (route) => {
    const name = /visual-([a-z-]+)/.exec(route.request().url())?.[1] as
      keyof typeof VISUAL_IMAGES | undefined;
    const file = name ? VISUAL_IMAGES[name] : undefined;
    if (!file) return route.abort();
    return route.fulfill({ path: join(MOCKUPS, "images", file) });
  });
}

async function openPage(
  browser: Browser,
  session: Session,
  screen: Screen,
  url: string,
  width: number,
  locale: string,
) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
    locale,
  });
  await context.addInitScript(NAME_SHIM);
  await routeImages(context);
  await session(context, screen.role);
  const page = await context.newPage();
  await page.goto(`${BASE_URL}${url}`);
  await settle(page);
  return { context, page };
}

const describe = (m: Measured) =>
  m.kind === "text" ? m.text.slice(0, 60) : `${m.kind} ${m.w}×${m.h}@${m.x},${m.y}`;
const withinTwo = (pairs: Pair[]) => pairs.filter((p) => largestDelta(p) <= 2).length;

async function compareScreen(browser: Browser, session: Session, refs: VisualRefs, screen: Screen) {
  const mirrored = rtl && screen.locale !== "ar";
  const locale = rtl ? "ar" : screen.locale;
  const variant = mirrored ? `${screen.name}-rtl` : screen.name;
  const dir = join(OUT, variant);
  mkdirSync(dir, { recursive: true });
  const url = addressOf(screen, refs, locale);

  let mockup = await measureMockup(browser, screen, dir);
  const { context, page } = await openPage(browser, session, screen, url, screen.width, locale);
  const result = await page.evaluate(collectElements, "body");
  await page.screenshot({ path: join(dir, "result.png"), fullPage: true });
  await context.close();

  let mockupImage = readPng(join(dir, "mockup.png"));
  if (mirrored) {
    mockup = mirror(mockup, screen.width);
    mockupImage = flipHorizontally(mockupImage);
    writeFileSync(join(dir, "mockup.png"), PNG.sync.write(mockupImage));
  }
  const resultImage = readPng(join(dir, "result.png"));
  const diffPercent = diffImages(mockupImage, resultImage, join(dir, "diff.png"));
  const comparison = compareMeasurements(mockup, result);
  const pairs = [...comparison.texts.matched, ...comparison.boxes.matched];
  const report: ScreenReport = {
    screen: screen.name,
    variant,
    url,
    width: screen.width,
    heights: { mockup: mockupImage.height, result: resultImage.height },
    diffPercent,
    texts: {
      mockup: mockup.filter((m) => m.kind === "text").length,
      matched: comparison.texts.matched.length,
      withinTwoPx: withinTwo(comparison.texts.matched),
      missing: comparison.texts.missing.map(describe),
      extra: comparison.texts.extra.length,
    },
    boxes: {
      mockup: mockup.filter((m) => m.kind !== "text").length,
      matched: comparison.boxes.matched.length,
      withinTwoPx: withinTwo(comparison.boxes.matched),
      missing: comparison.boxes.missing.map(describe),
    },
    largestGeometry: [...pairs]
      .sort((a, b) => largestDelta(b) - largestDelta(a))
      .slice(0, 40)
      .map((p) => ({ text: describe(p.mockup), dx: p.dx, dy: p.dy, dw: p.dw, dh: p.dh })),
    styles: pairs
      .filter((p) => p.style.length > 0)
      .map((p) => ({ element: describe(p.mockup), differences: p.style })),
    ...(screen.note ? { note: screen.note } : {}),
  };
  writeFileSync(join(dir, "report.json"), JSON.stringify(report, null, 2));
  console.log(
    `${variant.padEnd(38)} diff ${diffPercent.toFixed(1).padStart(5)} %  texts ${report.texts.matched}/${report.texts.mockup} (${report.texts.withinTwoPx} ≤2px)  boxes ${report.boxes.matched}/${report.boxes.mockup} (${report.boxes.withinTwoPx} ≤2px)  styles ${report.styles.length}`,
  );
}

async function captureResponsive(
  browser: Browser,
  session: Session,
  refs: VisualRefs,
  screen: Screen,
) {
  const dir = join(OUT, "responsive");
  const baseline = join(OUT, "responsive-baseline");
  mkdirSync(dir, { recursive: true });
  for (const width of RESPONSIVE_WIDTHS) {
    const file = `${screen.name}-${width}.png`;
    const { context, page } = await openPage(
      browser,
      session,
      screen,
      addressOf(screen, refs),
      width,
      "fr",
    );
    await page.screenshot({ path: join(dir, file), fullPage: true });
    await context.close();
    if (flag("save-baseline")) {
      mkdirSync(baseline, { recursive: true });
      copyFileSync(join(dir, file), join(baseline, file));
    } else if (existsSync(join(baseline, file))) {
      const percent = diffImages(
        readPng(join(baseline, file)),
        readPng(join(dir, file)),
        join(dir, file.replace(".png", "-diff.png")),
      );
      console.log(`${file.padEnd(42)} vs baseline ${percent.toFixed(2)} %`);
    }
  }
}

async function main() {
  if (selected.length === 0) {
    console.log("Screens:\n" + SCREENS.map((s) => `  ${s.name} (${s.area})`).join("\n"));
    throw new Error("Name screens, or pass --area=<area> or --all.");
  }
  const database = await recreateVisualDatabase();
  const refs = await seedVisualFixtures(database.db);
  const secret = newSecret();
  const server = await startServer(database.url, secret);
  const browser = await chromium.launch();
  const sessions = new Map<Role, Awaited<ReturnType<BrowserContext["cookies"]>>>();
  const session: Session = async (context, role) => {
    const cookies = sessions.get(role);
    if (cookies) await context.addCookies(cookies);
  };
  try {
    // One code per account, requested in turn: the resend cooldown refuses a second one.
    for (const role of new Set(selected.map((s) => s.role))) {
      if (role === "anonymous") continue;
      const context = await browser.newContext();
      await signIn(database.db, secret, refs.emails[role], context);
      sessions.set(role, await context.cookies());
      await context.close();
    }
    const queue = [...selected];
    const work = async () => {
      for (let screen = queue.shift(); screen; screen = queue.shift()) {
        try {
          await compareScreen(browser, session, refs, screen);
          if (flag("responsive")) await captureResponsive(browser, session, refs, screen);
        } catch (error) {
          console.error(
            `${screen.name}: ${error instanceof Error ? error.message : String(error)}`,
          );
          process.exitCode = 1;
        }
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, work));
    writeIndex(OUT);
    console.log(`\nOpen ${join(OUT, "index.html")}`);
  } finally {
    await browser.close();
    stopServer(server);
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
