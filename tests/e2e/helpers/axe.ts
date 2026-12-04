import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Base UI's visually hidden focus guards around an open popup. On WebKit they take
 * `role="button"` without a name on purpose (VoiceOver's cursor must hit them to stay
 * in the focus trap). Exclude them only where a Base UI popup is open.
 */
export const BASE_UI_FOCUS_GUARDS = "[data-base-ui-focus-guard]";

/** Fails with the rule ids and targets of every WCAG 2.2 AA violation on the page. */
export async function expectNoAccessibilityViolations(
  page: Page,
  options: { include?: string; exclude?: string } = {},
) {
  // A streamed re-render (after a Server Action) can leave <title> empty for a moment;
  // wait for it so the audit sees the settled page. A page that never gets a title
  // still fails here.
  await expect(page).toHaveTitle(/\S/);
  // Entrance animations (the bottom bar fades in) would be measured at partial opacity
  // on a slow run: audit the settled page. Endless animations (shimmer) are not awaited.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const builder = new AxeBuilder({ page }).withTags(WCAG_AA_TAGS);
  if (options.include) builder.include(options.include);
  if (options.exclude) builder.exclude(options.exclude);
  const results = await builder.analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) })),
  ).toEqual([]);
}
