import { gunzipSync } from "node:zlib";

import { expect, type Page, test } from "@playwright/test";

type CapturedEvent = { event: string; properties: Record<string, unknown> };

async function prepare(page: Page, doNotTrack = false) {
  await page.addInitScript((dnt) => {
    // Simulate an ordinary user: the SDK deliberately ignores automated browsers.
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgentData", { value: undefined });
    Object.defineProperty(navigator, "doNotTrack", { value: dnt ? "1" : null });
    let idleRequests = 0;
    window.requestIdleCallback = () => {
      idleRequests++;
      document.documentElement.dataset.idleRequests = String(idleRequests);
      return idleRequests;
    };
    window.cancelIdleCallback = () => {};
  }, doNotTrack);
  const analytics: CapturedEvent[] = [];
  const errors: string[] = [];
  await page.route("https://telemetry.example.com/**", async (route) => {
    let data = route.request().postDataBuffer();
    if (!data) throw new Error("Expected a PostHog capture body");
    if (data[0] === 0x1f && data[1] === 0x8b) data = gunzipSync(data);
    const payload = JSON.parse(data.toString()) as { batch: CapturedEvent[] };
    analytics.push(...payload.batch);
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"status":1}' });
  });
  await page.route("https://errors.example.com/**", async (route) => {
    errors.push(route.request().postData() ?? "");
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  return { analytics, errors };
}

for (const locale of ["fr", "ar"] as const) {
  test(`deferred SDKs capture private page views after interaction (${locale})`, async ({
    page,
  }) => {
    const { analytics, errors } = await prepare(page);
    await page.goto(`/${locale}?email=sara@example.com&token=secret`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    // Analytics, error reporting and the service-worker registration wait for idle.
    await expect(page.locator("html")).toHaveAttribute("data-idle-requests", "3");
    expect(analytics).toEqual([]);
    expect(errors).toEqual([]);
    const initialScripts = await page
      .locator("script[src]")
      .evaluateAll((scripts) => scripts.map((script) => script.getAttribute("src")));
    for (const script of initialScripts) {
      if (!script) continue;
      const content = await (await page.request.get(script)).text();
      expect(content).not.toContain("person_profiles");
    }
    await page.keyboard.press("Tab");
    await expect
      .poll(() => analytics.filter((event) => event.event === "$pageview").length, {
        timeout: 12_000,
      })
      .toBe(1);
    await page.getByRole("banner").locator("summary").click();
    await page.locator(`a[href="/${locale}/contact"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/contact$`));
    await expect
      .poll(() => analytics.filter((event) => event.event === "$pageview").length, {
        timeout: 12_000,
      })
      .toBe(2);
    expect(
      analytics
        .filter((event) => event.event === "$pageview")
        .map((event) => ({ route: event.properties.route, locale: event.properties.locale })),
    ).toEqual([
      { route: "/", locale },
      { route: "/contact", locale },
    ]);
    for (const value of [
      "sara@example.com",
      "secret",
      "$current_url",
      "$referrer",
      "$title",
      "$set",
    ]) {
      expect(JSON.stringify(analytics)).not.toContain(value);
    }
  });
}

test("early browser errors are delivered once, scrubbed and network noise filtered", async ({
  page,
}) => {
  const { errors } = await prepare(page);
  await page.goto("/fr?token=secret");
  await expect(page.locator("html")).toHaveAttribute("data-idle-requests", "3");
  await page.evaluate(() => {
    setTimeout(() => {
      throw new TypeError("Sara sara@example.com +22212345678 token=secret");
    }, 0);
  });
  // The bootstrap has queued the error; SDK loading still requires interaction.
  await expect.poll(() => errors.length).toBe(0);
  await page.keyboard.press("Tab");
  await expect.poll(() => errors.length, { timeout: 10_000 }).toBe(1);
  expect(errors[0]).toContain('"value":"[redacted]"');
  expect(errors[0]).toContain('"route":"/"');
  expect(errors[0]).toContain('"environment":"preview"');
  expect(errors[0]).toContain('"infer_ip":"never"');
  for (const value of ["Sara", "sara@example.com", "+22212345678", "secret", '"request":']) {
    expect(errors[0]).not.toContain(value);
  }
  await page.evaluate(() => {
    for (const message of [
      "Failed to fetch",
      "Load failed",
      "NetworkError when attempting to fetch resource.",
    ]) {
      setTimeout(() => {
        throw new TypeError(message);
      }, 0);
    }
    setTimeout(() => {
      throw new ReferenceError("unexpected browser failure");
    }, 0);
  });
  await expect
    .poll(() => errors.filter((body) => body.includes('"type":"ReferenceError"')).length)
    .toBe(1);
  expect(errors).toHaveLength(2);
});

test("Do Not Track prevents every analytics request", async ({ page }) => {
  const { analytics } = await prepare(page, true);
  await page.goto("/ar");
  // Error reporting and the service-worker registration; analytics never schedules.
  await expect(page.locator("html")).toHaveAttribute("data-idle-requests", "2");
  await page.keyboard.press("Tab");
  await page.getByRole("banner").locator("summary").click();
  await page.locator('a[href="/ar/contact"]').first().click();
  await expect(page).toHaveURL(/\/ar\/contact$/);
  expect(analytics).toEqual([]);
});

test("the install funnel reaches PostHog with bounded properties", async ({ page }) => {
  const { analytics } = await prepare(page);
  await page.goto("/fr/install");
  await expect(page.locator("html")).toHaveAttribute("data-idle-requests", "3");

  async function offer(outcome: "accepted" | "dismissed") {
    await expect
      .poll(() =>
        page.evaluate((choice) => {
          const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
            prompt: async () => {},
            userChoice: Promise.resolve({ outcome: choice }),
          });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        }, outcome),
      )
      .toBe(true);
    await page.getByRole("tab", { name: "Android" }).click();
    const install = page.getByRole("button", { name: "Installer", exact: true });
    await install.click();
    await expect(install).toHaveCount(0);
  }

  await offer("dismissed");
  await offer("accepted");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("appinstalled"));
    window.dispatchEvent(new Event("appinstalled"));
  });
  await expect(page.getByText("Tout est prêt !")).toHaveCount(1);
  await expect
    .poll(
      () =>
        analytics
          .filter(({ event }) => /^(app_installed|install_offer_)/.test(event))
          .map(({ event }) => event),
      { timeout: 12_000 },
    )
    .toEqual([
      "install_offer_shown",
      "install_offer_dismissed",
      "install_offer_shown",
      "install_offer_accepted",
      "app_installed",
    ]);
  const shown = analytics.find(({ event }) => event === "install_offer_shown");
  expect(shown?.properties).toMatchObject({ variant: "native_prompt", trigger: "install_page" });

  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-idle-requests", "3");
  await page.keyboard.press("Tab");
  await expect
    .poll(() => analytics.filter(({ event }) => event === "app_launched_standalone").length, {
      timeout: 12_000,
    })
    .toBe(1);
});
