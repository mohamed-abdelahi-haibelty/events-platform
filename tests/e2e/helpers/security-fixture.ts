import { expect, test as base } from "@playwright/test";

export const test = base.extend({
  context: async ({ context }, run) => {
    const violations = new Set<string>();
    await context.exposeBinding("recordCspViolation", ({ frame }, directive: string) => {
      if (frame.parentFrame() === null) violations.add(directive);
    });
    await context.addInitScript(() => {
      const record = Reflect.get(window, "recordCspViolation");
      document.addEventListener("securitypolicyviolation", (event) => {
        void record(event.effectiveDirective);
      });
    });
    await run(context);
    expect([...violations], "Content Security Policy violations").toEqual([]);
  },
});
