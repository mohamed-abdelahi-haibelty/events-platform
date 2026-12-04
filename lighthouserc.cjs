module.exports = {
  ci: {
    collect: {
      // Five runs, median: one noisy run (shared CI machines) cannot decide the result.
      numberOfRuns: 5,
      settings: {
        formFactor: "mobile",
        throttlingMethod: "simulate",
        throttling: { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 },
        chromeFlags: "--no-sandbox --disable-dev-shm-usage",
        // Preview noindex is mandatory and tested separately. Measure the remaining
        // SEO audits without treating that deliberate exclusion as a production bug.
        skipAudits: ["is-crawlable"],
      },
    },
    assert: {
      aggregationMethod: "median",
      assertions: {
        "categories:performance": ["error", { minScore: 0.9 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["error", { minScore: 0.95 }],
        "categories:seo": ["error", { minScore: 0.95 }],
        "largest-contentful-paint": ["error", { maxNumericValue: 2500 }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.1 }],
      },
    },
    upload: { target: "filesystem", outputDir: "lighthouse-reports" },
  },
};
