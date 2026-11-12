import { describe, expect, test } from "vitest";

import {
  checkTranslations,
  collectKeyUsage,
  compareCatalogues,
  findUnusedKeys,
} from "../../scripts/i18n-catalogues";

const complete = {
  fr: { home: { title: "Accueil", lead: "Bienvenue" } },
  ar: { home: { title: "الرئيسية", lead: "مرحبًا" } },
  en: { home: { title: "Home", lead: "Welcome" } },
};

describe("catalogue parity", () => {
  test("accepts catalogues with the same keys and non-empty values", () => {
    expect(compareCatalogues(complete)).toEqual([]);
  });

  test("flags a key missing from one catalogue", () => {
    const problems = compareCatalogues({
      ...complete,
      ar: { home: { title: "الرئيسية" } },
    });
    expect(problems).toEqual(['ar: missing key "home.lead"']);
  });

  test("flags a key that exists only in a non-French catalogue", () => {
    const problems = compareCatalogues({
      ...complete,
      en: { home: { title: "Home", lead: "Welcome", extra: "Extra" } },
    });
    expect(problems).toEqual(['fr: missing key "home.extra"', 'ar: missing key "home.extra"']);
  });

  test("flags an empty or blank value", () => {
    const problems = compareCatalogues({
      ...complete,
      fr: { home: { title: "", lead: "   " } },
    });
    expect(problems).toEqual([
      'fr: empty value for "home.title"',
      'fr: empty value for "home.lead"',
    ]);
  });

  test("flags a value that is not a string", () => {
    const problems = compareCatalogues({
      ...complete,
      en: { home: { title: "Home", lead: 3 } },
    });
    expect(problems).toEqual(['en: "home.lead" must be a string']);
  });
});

describe("key usage in source files", () => {
  test("reads literal keys from server and client translators", () => {
    const usage = collectKeyUsage(
      "page.tsx",
      `
      export async function generateMetadata() {
        const t = await getTranslations({ locale, namespace: "home" });
        return { title: t("title") };
      }
      export default async function Page() {
        const t = await getTranslations("events.list");
        return <p>{t.rich("empty", { strong })}{t("count", { count: 2 })}</p>;
      }
      function Client() {
        const tr = useTranslations();
        return tr("common.appName");
      }
      `,
    );
    expect([...usage.keys].sort()).toEqual([
      "common.appName",
      "events.list.count",
      "events.list.empty",
      "home.title",
    ]);
    expect(usage.dynamic).toEqual([]);
  });

  test("resolves each translator in its own scope", () => {
    const usage = collectKeyUsage(
      "page.tsx",
      `
      async function A() { const t = await getTranslations("a"); return t("x"); }
      async function B() { const t = await getTranslations("b"); return t("y"); }
      `,
    );
    expect([...usage.keys].sort()).toEqual(["a.x", "b.y"]);
  });

  test("records a computed key with its namespace and line", () => {
    const usage = collectKeyUsage(
      "error-message.tsx",
      `const t = useTranslations("errors");
       export const message = (code) => t(code);`,
    );
    expect(usage.dynamic).toEqual([{ file: "error-message.tsx", line: 2, namespace: "errors" }]);
  });

  test("ignores functions that are not translators", () => {
    const usage = collectKeyUsage("x.ts", `const t = setTimeout; t("not a key"); format("x");`);
    expect(usage.keys.size).toBe(0);
  });
});

describe("unused keys", () => {
  const keys = ["home.title", "home.lead", "errors.UNEXPECTED", "nav.home"];

  test("lists keys no source file uses", () => {
    expect(findUnusedKeys(keys, new Set(["home.title"]), [])).toEqual([
      "home.lead",
      "errors.UNEXPECTED",
      "nav.home",
    ]);
  });

  test("a key read as a whole object marks its children as used", () => {
    expect(findUnusedKeys(["home.title", "home.lead"], new Set(["home"]), [])).toEqual([]);
  });

  test("shared namespaces are exempt", () => {
    expect(findUnusedKeys(keys, new Set(["home.title", "home.lead"]), ["errors", "nav"])).toEqual(
      [],
    );
  });
});

describe("full check", () => {
  const source = {
    file: "page.tsx",
    text: `const t = useTranslations("home"); t("title"); t("lead");`,
  };

  test("passes complete, used catalogues", () => {
    expect(
      checkTranslations({ catalogues: complete, sources: [source], sharedNamespaces: [] }),
    ).toEqual([]);
  });

  test("reports unused keys and computed keys outside shared namespaces", () => {
    const problems = checkTranslations({
      catalogues: complete,
      sources: [{ file: "page.tsx", text: `const t = useTranslations("home"); t(key);` }],
      sharedNamespaces: [],
    });
    expect(problems).toEqual([
      'page.tsx:1: computed key in namespace "home"; use literal keys, or make "home" a shared namespace',
      'unused key "home.title"',
      'unused key "home.lead"',
    ]);
  });

  test("allows computed keys in a shared namespace", () => {
    expect(
      checkTranslations({
        catalogues: complete,
        sources: [{ file: "page.tsx", text: `const t = useTranslations("home"); t(key);` }],
        sharedNamespaces: ["home"],
      }),
    ).toEqual([]);
  });
});
