import { existsSync, readFileSync } from "node:fs";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

// Physical-direction Tailwind utilities are forbidden: layout must use logical
// properties so Arabic renders right-to-left (architecture invariant 13).
// Matches e.g. `ml-4`, `-mr-2`, `md:pl-6`, `left-0`, `border-r`, `rounded-l-lg`,
// `text-left`, `float-right`, `scroll-ml-2`.
const PHYSICAL_CLASS =
  "(^|[\\s:!\\-])(m[lr]|p[lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|scroll-m[lr]|scroll-p[lr])-|(^|[\\s:!])(border-[lr]|rounded-[lr]|rounded-[tb][lr])(\\s|$)|(^|[\\s:!])(text|float|clear)-(left|right)(\\s|$)";

const PHYSICAL_CLASS_MESSAGE =
  "Use logical Tailwind classes (ms-/me-/ps-/pe-/start-/end-/text-start/text-end), never physical left/right ones.";

// Raw colours are forbidden outside src/app/globals.css: components use the design tokens
// (`bg-primary`, `var(--accent)`) so that changing a token changes every component.
// Matches hex colours (`#18181B`, `bg-[#fff]`) and colour functions (`rgb(`, `oklch(`…).
const RAW_COLOUR =
  "#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})([^0-9a-zA-Z_-]|$)|(^|[^a-zA-Z-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\(";

const RAW_COLOUR_MESSAGE =
  "Use a design token (bg-primary, text-muted-foreground, var(--accent)…); raw colours live only in src/app/globals.css.";

const styleSelectors = [
  {
    selector: `Literal[value=/${PHYSICAL_CLASS}/]`,
    message: PHYSICAL_CLASS_MESSAGE,
  },
  {
    selector: `TemplateElement[value.raw=/${PHYSICAL_CLASS}/]`,
    message: PHYSICAL_CLASS_MESSAGE,
  },
  {
    selector: `Literal[value=/${RAW_COLOUR}/]`,
    message: RAW_COLOUR_MESSAGE,
  },
  {
    selector: `TemplateElement[value.raw=/${RAW_COLOUR}/]`,
    message: RAW_COLOUR_MESSAGE,
  },
];

const sourceStyleRules = { "no-restricted-syntax": ["error", ...styleSelectors] };

// User-visible text comes from the translation catalogues (architecture invariant 13):
// no text between JSX tags, and no literal in attributes that people read or hear.
// Empty strings stay allowed (`alt=""` marks a decorative image).
const TEXT_ATTRIBUTES =
  "^(alt|title|placeholder|label|aria-label|aria-description|aria-placeholder|aria-roledescription|aria-valuetext)$";
const TEXT_ATTRIBUTE_MESSAGE =
  "User-visible text must come from the translation catalogues (useTranslations/getTranslations).";

const uiTextRules = {
  "no-restricted-syntax": [
    "error",
    ...styleSelectors,
    {
      selector: `JSXAttribute[name.name=/${TEXT_ATTRIBUTES}/] > Literal[value=/\\S/]`,
      message: TEXT_ATTRIBUTE_MESSAGE,
    },
    {
      selector: `JSXAttribute[name.name=/${TEXT_ATTRIBUTES}/] > JSXExpressionContainer > Literal[value=/\\S/]`,
      message: TEXT_ATTRIBUTE_MESSAGE,
    },
  ],
  "react/jsx-no-literals": [
    "error",
    {
      noStrings: true,
      ignoreProps: true,
      allowedStrings: ["·", "—", "–", "•", "/", "|", "×", "+", "%", ":", "(", ")"],
    },
  ],
};

// Dependency direction: app → features → lib / db. lib never imports features or app.
// Navigation goes through the locale-aware helpers, so links keep the locale and the
// localised pathnames (`/fr/evenements`). `notFound`, `useParams`… stay allowed.
const NAVIGATION_MESSAGE =
  "Use the locale-aware helpers from @/lib/i18n/navigation (Link, redirect, permanentRedirect, useRouter, usePathname).";
const rawNavigation = [
  { name: "next/link", message: NAVIGATION_MESSAGE },
  {
    name: "next/navigation",
    importNames: ["redirect", "permanentRedirect", "useRouter", "usePathname"],
    message: NAVIGATION_MESSAGE,
  },
];

// One rule entry per file group: in flat config a later entry replaces an earlier one.
const restrictImports = (groups) => ({
  "no-restricted-imports": ["error", { paths: rawNavigation, patterns: groups }],
});

const noApp = {
  group: ["@/app", "@/app/*", "**/app/*"],
  message: "Only src/app may import from src/app (dependency direction app → features → lib/db).",
};
const noFeatures = {
  group: ["@/features", "@/features/*"],
  message:
    "src/lib and src/db must not import from features (dependency direction app → features → lib/db).",
};
const noCrossFeatureInternals = {
  group: ["@/features/*/components", "@/features/*/components/*", "@/features/*/actions"],
  message:
    "A feature may import another feature's queries.ts or lib/, never its components or actions. Inside a feature, use relative imports.",
};

/**
 * What git ignores, as ESLint globs: `.gitignore` and the machine's own
 * `.git/info/exclude` (absent in CI). Re-include rules (`!…`) are left out; the
 * repository's only ones keep Yarn folders and `.env.example`, which are not linted.
 */
function gitIgnoredGlobs() {
  return [".gitignore", ".git/info/exclude"]
    .filter((file) => existsSync(file))
    .flatMap((file) => readFileSync(file, "utf8").split("\n"))
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && !line.startsWith("!"))
    .flatMap((line) => {
      const anchored = line.startsWith("/");
      const glob = (
        anchored ? line.slice(1) : line.startsWith("**/") ? line : `**/${line}`
      ).replace(/\/$/, "");
      return [glob, `${glob}/**`];
    });
}

const gitIgnored = gitIgnoredGlobs();

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,mts}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          "ts-nocheck": true,
          minimumDescriptionLength: 10,
        },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: { ...sourceStyleRules, ...restrictImports([]) },
  },
  {
    files: ["src/app/**/*.tsx", "src/components/**/*.tsx", "src/features/**/*.tsx"],
    ignores: ["src/components/ui/**"],
    rules: uiTextRules,
  },
  {
    // The design-system reference shows sample content and is a 404 in production.
    files: ["src/app/[[]locale]/dev/**/*.tsx"],
    rules: { ...sourceStyleRules, "react/jsx-no-literals": "off" },
  },
  {
    files: ["src/lib/**/*.{ts,tsx}", "src/db/**/*.{ts,tsx}"],
    rules: restrictImports([noApp, noFeatures]),
  },
  {
    files: ["src/features/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}", "src/sw/**/*.{ts,tsx}"],
    rules: restrictImports([noApp, noCrossFeatureInternals]),
  },
  prettier,
  globalIgnores([
    ".next/**",
    ".next-preview/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "src/messages/*.d.json.ts",
    // Generated by scripts/build-service-worker.ts from src/sw/ (which is linted).
    "public/sw.js",
  ]),
  // Files git ignores (generated output, local tool folders) are not part of the project;
  // `pnpm format:check` already skips them through `git ls-files`.
  ...(gitIgnored.length ? [globalIgnores(gitIgnored, "Git-ignored files")] : []),
]);

export default eslintConfig;
