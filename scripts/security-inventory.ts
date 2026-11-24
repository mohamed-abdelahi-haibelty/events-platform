import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const methods = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
const sourceRoot = fileURLToPath(new URL("../src", import.meta.url));

function isServerDirective(node: ts.Node) {
  return (
    ts.isExpressionStatement(node) &&
    ts.isStringLiteral(node.expression) &&
    node.expression.text === "use server"
  );
}

function exportedNames(statement: ts.Statement): string[] {
  if (ts.isExportDeclaration(statement)) {
    if (!statement.exportClause || !ts.isNamedExports(statement.exportClause))
      throw new Error("Use named exports for server entry points");
    return statement.isTypeOnly
      ? []
      : statement.exportClause.elements
          .filter((entry) => !entry.isTypeOnly)
          .map((entry) => entry.name.text);
  }
  if (ts.isExportAssignment(statement)) return ["default"];
  if (!ts.canHaveModifiers(statement)) return [];
  const modifiers = ts.getModifiers(statement);
  if (!modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) return [];
  if (modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword))
    return ["default"];
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations.map(({ name }) => name.getText());
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement))
    return statement.name ? [statement.name.text] : [];
  return [];
}

/** Finds app route methods and module-level Server Actions, including re-exports. */
export function securityInventory() {
  return readdirSync(sourceRoot, { recursive: true, encoding: "utf8" })
    .filter((path) => /\.[jt]sx?$/.test(path) && !/\.(test|spec|d)\.[jt]sx?$/.test(path))
    .flatMap((path) => {
      const fullPath = resolve(sourceRoot, path);
      const source = ts.createSourceFile(
        path,
        readFileSync(fullPath, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      function checkInline(node: ts.Node) {
        if (isServerDirective(node) && node.parent !== source)
          throw new Error(`Move inline Server Actions to an inventoried module: ${path}`);
        ts.forEachChild(node, checkInline);
      }
      ts.forEachChild(source, checkInline);
      const isRoute = /^app\/.*\/route\.[jt]sx?$/.test(path);
      const isActionModule = source.statements.some(isServerDirective);
      if (!isRoute && !isActionModule) return [];
      return source.statements
        .flatMap(exportedNames)
        .filter((name) => isActionModule || methods.test(name))
        .map((name) => `src/${path}#${name}`);
    })
    .sort();
}

if (process.argv[1] && relative(fileURLToPath(import.meta.url), resolve(process.argv[1])) === "")
  process.stdout.write(`${securityInventory().join("\n")}\n`);
