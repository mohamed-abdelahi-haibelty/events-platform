import { expect, type Page, type TestInfo } from "@playwright/test";

export async function checkAdminLayout(page: Page, testInfo: TestInfo, screen: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 360,
  );
  if (process.env.ADMIN_VISUAL_EVIDENCE === "1") {
    const heading = page.getByRole("heading", { level: 1 });
    await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: testInfo.outputPath(`${screen}.png`) });
  }
}
