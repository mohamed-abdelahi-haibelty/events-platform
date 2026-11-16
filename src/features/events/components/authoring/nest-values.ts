type Node = Record<string, unknown> | unknown[];

/**
 * Turns dotted control names into the nested input the step schemas parse:
 * `translations.fr.title` → `{ translations: { fr: { title } } }` and `days.0.label` →
 * `{ days: [{ label }] }`. Error paths join back to the same names, so each error
 * lands under its control.
 */
export function nestValues(flat: Record<string, unknown>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(flat)) {
    const parts = name.split(".");
    let node: Node = root;
    parts.forEach((part, index) => {
      const key: string | number = Array.isArray(node) ? Number(part) : part;
      const container = node as Record<string | number, unknown>;
      if (index === parts.length - 1) {
        container[key] = value;
        return;
      }
      const nextIsIndex = /^\d+$/.test(parts[index + 1] ?? "");
      container[key] ??= nextIsIndex ? [] : {};
      node = container[key] as Node;
    });
  }
  return root;
}
