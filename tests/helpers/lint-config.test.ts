import { ESLint } from "eslint";
import { describe, expect, test } from "vitest";

const eslint = new ESLint();

async function getRuleIds(source: string, filePath: string) {
  const results = await eslint.lintText(source, { filePath });
  return results.flatMap((result) => result.messages.map((message) => message.ruleId));
}

describe("logical Tailwind properties", () => {
  test.each([
    "ml-4",
    "text-left",
    "md:-mr-2",
    "border-r",
    "rounded-tl-lg",
    "left-0",
    "float-right",
    "scroll-ml-2",
  ])("rejects %s", async (className) => {
    expect(
      await getRuleIds(`export const classes = "${className}";`, "src/components/example.ts"),
    ).toContain("no-restricted-syntax");
  });

  test.each(["ms-4 pe-2 text-start start-0 border-s", "left", "right"])(
    "accepts %s",
    async (className) => {
      expect(
        await getRuleIds(`export const classes = "${className}";`, "src/components/example.ts"),
      ).toEqual([]);
    },
  );

  test("checks template literals too", async () => {
    expect(
      await getRuleIds("export const classes = `ml-4`;", "src/components/example.ts"),
    ).toContain("no-restricted-syntax");
  });
});

describe("raw colours outside globals.css", () => {
  test.each([
    'export const fill = "#18181B";',
    'export const classes = "bg-[#fff] p-4";',
    'export const shadow = "0 0 4px #c8f16980";',
    'export const colour = "rgb(24 24 27 / 0.1)";',
    'export const colour = "oklch(0.2 0 0)";',
    "export const classes = `text-[#abc]`;",
  ])("rejects %s", async (source) => {
    expect(await getRuleIds(source, "src/components/example.tsx")).toContain(
      "no-restricted-syntax",
    );
  });

  test.each([
    'export const classes = "bg-primary text-muted-foreground";',
    'export const colour = "var(--accent)";',
    'export const anchor = "#main-content";',
    'export const anchor = "#faq";',
  ])("accepts %s", async (source) => {
    expect(await getRuleIds(source, "src/components/example.tsx")).toEqual([]);
  });

  test("checks JSX attribute values", async () => {
    expect(
      await getRuleIds(
        'export const Dot = () => <circle fill="#FFFFFF" />;',
        "src/components/example.tsx",
      ),
    ).toContain("no-restricted-syntax");
  });
});

describe("dependency direction", () => {
  test.each([
    ["src/lib/example.ts", "@/app/page"],
    ["src/lib/example.ts", "../../app/page"],
    ["src/lib/example.ts", "@/features/events/queries"],
    ["src/features/events/example.ts", "@/features/cards/components/card"],
    ["src/features/events/example.ts", "@/features/cards/actions"],
  ])("rejects %s importing %s", async (filePath, target) => {
    expect(await getRuleIds(`export { value } from "${target}";`, filePath)).toContain(
      "no-restricted-imports",
    );
  });

  test.each(["@/features/cards/queries", "@/features/cards/lib/eligibility", "@/lib/config"])(
    "allows a feature to import %s",
    async (target) => {
      expect(
        await getRuleIds(`export { value } from "${target}";`, "src/features/events/example.ts"),
      ).toEqual([]);
    },
  );
});
