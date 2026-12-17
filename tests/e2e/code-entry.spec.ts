import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";

import { expect, type Locator } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { readSignInCode } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";

async function pasteCode(field: Locator, text: string) {
  await field.evaluate((input, text) => {
    const clipboard = new DataTransfer();
    clipboard.setData("text/plain", text);
    input.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: clipboard }),
    );
  }, text);
}

for (const locale of ["fr", "ar"] as const) {
  test(`code entry supports grouped paste and keyboard editing in ${locale}`, async ({ page }) => {
    const email = `code-entry-${randomUUID()}@example.test`;
    await page.setViewportSize({ width: 360, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/${locale === "fr" ? "connexion" : "sign-in"}`);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('form button[type="submit"]').click();
    const code = page.locator('input[name="code"]');
    await expect(code).toBeVisible();
    await expect(code).toBeFocused();
    await expect(code).toHaveAttribute("autocomplete", "one-time-code");
    // The first complete code sends itself; later corrections wait for the button.
    await pasteCode(code, "000000");
    await expect(page.locator("form").last().getByRole("alert")).toBeVisible();
    for (const text of ["482 913", "482\u00a0913", "\u2066482 913\u2069"]) {
      await code.fill("");
      await pasteCode(code, text);
      await expect(code).toHaveValue("482913");
    }
    await code.fill("");
    await code.pressSequentially("012345");
    await expect(code).toHaveValue("012345");
    await code.press("ArrowLeft");
    await code.press("Backspace");
    await expect(code).toHaveValue("01235");
    await code.pressSequentially("4");
    await expect(code).toHaveValue("012345");
    await code.press("ControlOrMeta+A");
    await code.pressSequentially("123456");
    await expect(code).toHaveValue("123456");
    const bounds = await code.boundingBox();
    if (!bounds) throw new Error("Code entry is missing");
    await code.click({ position: { x: (bounds.width * 2.5) / 6, y: bounds.height / 2 } });
    await code.pressSequentially("9");
    await expect(code).toHaveValue("129456");
    await code.evaluate((field: HTMLInputElement) => field.setSelectionRange(1, 3));
    await pasteCode(code, "0 8");
    await expect(code).toHaveValue("108456");
    await expect(page).toHaveURL(/connexion|sign-in/);
    const shadows = await code
      .locator("..")
      .evaluate((group) =>
        [group, ...group.querySelectorAll('[aria-hidden="true"] > span')].map(
          (element) => getComputedStyle(element).boxShadow,
        ),
      );
    expect(shadows.every((shadow) => shadow === "none")).toBe(true);
    await expectNoAccessibilityViolations(page);
    await mkdir("/tmp/hec-code-entry-review", { recursive: true });
    await page.screenshot({ path: `/tmp/hec-code-entry-review/${locale}-360.png` });
    await page
      .locator("form")
      .last()
      .screenshot({
        path: `/tmp/hec-code-entry-review/${locale}-code-360.png`,
        scale: "css",
      });
    await page.setViewportSize({ width: 1280, height: 900 });
    await expectNoAccessibilityViolations(page);
    await page.screenshot({ path: `/tmp/hec-code-entry-review/${locale}-1280.png` });
    await page
      .locator("form")
      .last()
      .screenshot({
        path: `/tmp/hec-code-entry-review/${locale}-code-1280.png`,
        scale: "css",
      });
    const actual = await readSignInCode(email);
    await pasteCode(code, `${actual.slice(0, 3)}\u00a0${actual.slice(3)}`);
    await expect(code).toHaveValue(actual);
    await page.locator("form").last().locator('button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(locale === "fr" ? "/bienvenue" : "/welcome"));
  });
}
