/**
 * Logic of `pnpm i18n:check` (see scripts/i18n-check.ts), kept pure for unit tests.
 *
 * 1. Parity: every catalogue has the same keys, and every value is a non-blank string.
 * 2. Usage: every key is read somewhere in `src/`, found by parsing the source for
 *    next-intl translators (`useTranslations`, `getTranslations`, `createTranslator`)
 *    and their calls with literal keys (`t("title")`, `t.rich("lead", …)`).
 *
 * Shared namespaces hold vocabulary looked up by code or configuration (error codes,
 * validation issues, navigation items) and translated before the screens that use
 * them; they are exempt from the unused-key rule and may be read with computed keys.
 * Anywhere else a computed key is an error, because the check could not see it.
 */
import ts from "typescript";

export const SHARED_NAMESPACES = ["actions", "errors", "navigation", "validation"] as const;

const TRANSLATOR_FACTORIES = new Set(["useTranslations", "getTranslations", "createTranslator"]);
const TRANSLATOR_METHODS = new Set(["rich", "markup", "raw", "has"]);
const COMPUTED_NAMESPACE = "<computed>";

type Catalogue = unknown;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function flatten(catalogue: Catalogue, prefix = "", into = new Map<string, unknown>()) {
  if (!isPlainObject(catalogue)) return into;
  for (const [key, value] of Object.entries(catalogue)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (isPlainObject(value)) flatten(value, path, into);
    else into.set(path, value);
  }
  return into;
}

function allKeys(catalogues: Record<string, Catalogue>): string[] {
  const keys = new Set<string>();
  for (const catalogue of Object.values(catalogues)) {
    for (const key of flatten(catalogue).keys()) keys.add(key);
  }
  return [...keys];
}

/** Missing keys, blank values and non-string values, one message per problem. */
export function compareCatalogues(catalogues: Record<string, Catalogue>): string[] {
  const flat = Object.entries(catalogues).map(([locale, c]) => [locale, flatten(c)] as const);
  const problems: string[] = [];
  for (const key of allKeys(catalogues)) {
    for (const [locale, values] of flat) {
      if (!values.has(key)) problems.push(`${locale}: missing key "${key}"`);
      else if (typeof values.get(key) !== "string") {
        problems.push(`${locale}: "${key}" must be a string`);
      } else if ((values.get(key) as string).trim() === "") {
        problems.push(`${locale}: empty value for "${key}"`);
      }
    }
  }
  return problems;
}

export type DynamicKeyUsage = { file: string; line: number; namespace: string };
export type KeyUsage = { keys: Set<string>; dynamic: DynamicKeyUsage[] };

function stringValue(node: ts.Node | undefined): string | undefined {
  if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
    return node.text;
  }
  return undefined;
}

function unwrap(node: ts.Expression): ts.Expression {
  if (ts.isAwaitExpression(node) || ts.isParenthesizedExpression(node)) {
    return unwrap(node.expression);
  }
  return node;
}

/** The namespace of a translator factory call, "" for the root, undefined otherwise. */
function translatorNamespace(node: ts.Expression): string | undefined {
  const call = unwrap(node);
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return undefined;
  if (!TRANSLATOR_FACTORIES.has(call.expression.text)) return undefined;

  const [argument] = call.arguments;
  if (argument === undefined) return "";
  if (ts.isObjectLiteralExpression(argument)) {
    const property = argument.properties.find(
      (p): p is ts.PropertyAssignment =>
        ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "namespace",
    );
    if (property === undefined) return "";
    return stringValue(property.initializer) ?? COMPUTED_NAMESPACE;
  }
  return stringValue(argument) ?? COMPUTED_NAMESPACE;
}

/** The translator variable a call is made on: `t(…)` or `t.rich(…)`. */
function calledTranslator(call: ts.CallExpression): string | undefined {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    TRANSLATOR_METHODS.has(callee.name.text)
  ) {
    return callee.expression.text;
  }
  return undefined;
}

function join(namespace: string, key: string) {
  return namespace === "" ? key : `${namespace}.${key}`;
}

/** Full keys read in one source file, and the calls whose key could not be read. */
export function collectKeyUsage(file: string, text: string): KeyUsage {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const usage: KeyUsage = { keys: new Set(), dynamic: [] };
  const scopes: Map<string, string>[] = [];

  const lookup = (name: string) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const namespace = scopes[i]?.get(name);
      if (namespace !== undefined) return namespace;
    }
    return undefined;
  };

  const visit = (node: ts.Node) => {
    const opensScope = ts.isSourceFile(node) || ts.isBlock(node);
    if (opensScope) scopes.push(new Map());

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const namespace = translatorNamespace(node.initializer);
      if (namespace !== undefined) scopes.at(-1)?.set(node.name.text, namespace);
    }

    if (ts.isCallExpression(node)) {
      const translator = calledTranslator(node);
      const namespace = translator === undefined ? undefined : lookup(translator);
      if (namespace !== undefined) {
        const key = stringValue(node.arguments[0]);
        if (key !== undefined && namespace !== COMPUTED_NAMESPACE) {
          usage.keys.add(join(namespace, key));
        } else {
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
          usage.dynamic.push({ file, line, namespace });
        }
      }
    }

    ts.forEachChild(node, visit);
    if (opensScope) scopes.pop();
  };

  visit(source);
  return usage;
}

function isWithin(key: string, prefix: string) {
  return key === prefix || key.startsWith(`${prefix}.`);
}

/** Catalogue keys that no source reads, outside the shared namespaces. */
export function findUnusedKeys(
  keys: readonly string[],
  used: ReadonlySet<string>,
  sharedNamespaces: readonly string[],
): string[] {
  const usedKeys = [...used];
  return keys.filter(
    (key) =>
      !sharedNamespaces.some((namespace) => isWithin(key, namespace)) &&
      !usedKeys.some((usedKey) => isWithin(key, usedKey)),
  );
}

export type TranslationCheckInput = {
  catalogues: Record<string, Catalogue>;
  sources: readonly { file: string; text: string }[];
  sharedNamespaces: readonly string[];
};

/** Every problem `pnpm i18n:check` reports; empty when the catalogues are sound. */
export function checkTranslations({
  catalogues,
  sources,
  sharedNamespaces,
}: TranslationCheckInput): string[] {
  const used = new Set<string>();
  const problems = compareCatalogues(catalogues);

  for (const { file, text } of sources) {
    const usage = collectKeyUsage(file, text);
    for (const key of usage.keys) used.add(key);
    for (const { line, namespace } of usage.dynamic) {
      if (sharedNamespaces.some((shared) => isWithin(namespace, shared))) continue;
      problems.push(
        `${file}:${line}: computed key in namespace "${namespace}"; use literal keys, or make "${namespace}" a shared namespace`,
      );
    }
  }

  for (const key of findUnusedKeys(allKeys(catalogues), used, sharedNamespaces)) {
    problems.push(`unused key "${key}"`);
  }
  return problems;
}
