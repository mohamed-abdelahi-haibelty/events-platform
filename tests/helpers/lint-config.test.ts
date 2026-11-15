import { ESLint } from "eslint";
import { beforeAll, describe, expect, test } from "vitest";

const eslint = new ESLint();

async function getRuleIds(source: string, filePath: string) {
  const results = await eslint.lintText(source, { filePath });
  return results.flatMap((result) => result.messages.map((message) => message.ruleId));
}

// The first lint loads the full configuration and its parsers (several seconds on a
// busy machine); load it once here so each test measures only its own lint.
beforeAll(() => getRuleIds("export {};", "src/components/example.ts"), 60_000);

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

describe("user-visible text comes from the catalogues", () => {
  const PAGE = "src/app/[locale]/(public)/example/page.tsx";

  test.each([
    ["src/components/example.tsx", "export const A = () => <p>Bienvenue</p>;"],
    [PAGE, 'export const A = () => <h1>{"Accueil"}</h1>;'],
    ["src/features/events/components/example.tsx", "export const A = () => <span>Gratuit</span>;"],
  ])("rejects text between tags in %s", async (filePath, source) => {
    expect(await getRuleIds(source, filePath)).toContain("react/jsx-no-literals");
  });

  test.each([
    'export const A = () => <button aria-label="Fermer" />;',
    'export const A = () => <input placeholder="Rechercher" />;',
    'export const A = ({ Cover }) => <Cover alt={"Affiche"} />;',
    'export const A = () => <PageHeader title="Mes inscriptions" />;',
  ])("rejects a literal in a read attribute: %s", async (source) => {
    expect(await getRuleIds(source, "src/components/example.tsx")).toContain(
      "no-restricted-syntax",
    );
  });

  test.each([
    "export const A = ({ t }) => <p aria-label={t('label')}>{t('title')}</p>;",
    'export const A = ({ Cover }) => <Cover alt="" />;',
    'export const A = ({ a, b }) => <p className="text-small">{a} · {b}</p>;',
  ])("accepts %s", async (source) => {
    expect(await getRuleIds(source, "src/components/example.tsx")).toEqual([]);
  });

  test("the development-only design-system reference may show sample text", async () => {
    expect(
      await getRuleIds(
        "export const A = () => <p>Exemple</p>;",
        "src/app/[locale]/dev/ui/_components/example.tsx",
      ),
    ).toEqual([]);
  });
});

describe("locale-aware navigation", () => {
  test.each([
    ["src/components/example.tsx", 'export { default } from "next/link";'],
    ["src/app/[locale]/(public)/page.tsx", 'export { default } from "next/link";'],
    ["src/features/events/components/card.tsx", 'export { default } from "next/link";'],
    ["src/lib/example.ts", 'export { redirect } from "next/navigation";'],
    ["src/components/example.tsx", 'export { useRouter } from "next/navigation";'],
    ["src/components/example.tsx", 'export { usePathname } from "next/navigation";'],
  ])("rejects raw navigation in %s: %s", async (filePath, source) => {
    expect(await getRuleIds(source, filePath)).toContain("no-restricted-imports");
  });

  test.each([
    'export { Link, useRouter } from "@/lib/i18n/navigation";',
    'export { notFound, useParams } from "next/navigation";',
  ])("accepts %s", async (source) => {
    expect(await getRuleIds(source, "src/components/example.tsx")).toEqual([]);
  });
});
