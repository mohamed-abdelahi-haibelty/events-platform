import { execFileSync } from "node:child_process";

import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

// The template renderer loads locale JSON through tsx, as the integration harness
// does. Playwright's own loader does not support those dynamic JSON imports.
function renderEmail(locale: "fr" | "ar" | "en"): { html: string; text: string } {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "--eval",
        `import { renderEmail } from './src/lib/email/templates/index.ts';
         const email = await renderEmail('verification-code', {code:'482913', expiresInMinutes:10}, '${locale}');
         process.stdout.write(JSON.stringify(email));`,
      ],
      { encoding: "utf8" },
    ),
  ) as { html: string; text: string };
}

for (const locale of ["fr", "ar", "en"] as const) {
  test(`email code keeps its digit order when a client removes direction attributes (${locale})`, async ({
    page,
  }) => {
    const email = renderEmail(locale);
    await page.route("**/*", (route) => route.abort());
    await page.setContent(email.html);
    const code = page.locator("p").filter({ hasText: /^482\s913$/ });
    await expect(code).toHaveCount(1);
    // Some clients impose RTL on Arabic mail. Exercise the numeric fallback even
    // after both HTML direction attributes and inline direction styles are lost.
    await page.evaluate(() => {
      for (const element of document.querySelectorAll<HTMLElement>("*")) {
        element.removeAttribute("dir");
        element.style.removeProperty("direction");
        element.style.removeProperty("unicode-bidi");
      }
      document.body.dir = "rtl";
    });
    const positions = await code.evaluate((element) => {
      const text = element.firstChild;
      if (!text) throw new Error("Missing code text");
      const first = document.createRange();
      first.setStart(text, 0);
      first.setEnd(text, 1);
      const second = document.createRange();
      second.setStart(text, 4);
      second.setEnd(text, 5);
      return { first: first.getBoundingClientRect().x, second: second.getBoundingClientRect().x };
    });
    expect(positions.first).toBeLessThan(positions.second);
    expect((await code.textContent())?.replace(/\s/g, "")).toBe("482913");
    expect(email.text.startsWith("482 913\n")).toBe(true);
  });
}
