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

const sourceStyleRules = {
  "no-restricted-syntax": [
    "error",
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
  ],
};

// Dependency direction: app → features → lib / db. lib never imports features or app.
const restrictImports = (groups) => ({
  "no-restricted-imports": ["error", { patterns: groups }],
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
    rules: sourceStyleRules,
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
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "src/messages/*.d.json.ts",
  ]),
]);

export default eslintConfig;
