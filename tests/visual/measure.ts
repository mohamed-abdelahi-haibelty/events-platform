/** One measured element of a page: a text run, a filled box (tile, pill, button) or media. */
export type Measured = {
  kind: "text" | "box" | "media";
  tag: string;
  /** Own text, whitespace collapsed (text runs only). */
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: Record<string, string>;
};

/**
 * Runs inside the page (it is serialized, so it must not use anything from outside its
 * body). Text runs are measured by the extent of their own text nodes, so an inline
 * span and a full-width paragraph with the same words compare equal. Colours are read
 * back through a canvas so `oklch()`, `#hex` and `rgb()` all become `r,g,b,a`.
 */
export function collectElements(rootSelector: string): Measured[] {
  const root = document.querySelector(rootSelector) ?? document.body;
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const colours = new Map<string, string>();
  const rgba = (value: string) => {
    if (!canvas || value === "" || value === "none") return value;
    const known = colours.get(value);
    if (known) return known;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = "#000";
    canvas.fillStyle = value;
    canvas.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = canvas.getImageData(0, 0, 1, 1).data;
    const result =
      value.includes("rgba(0, 0, 0, 0)") || a === 0 ? "transparent" : `${r},${g},${b},${a}`;
    colours.set(value, result);
    return result;
  };
  const family = (value: string) =>
    (value.split(",")[0] ?? "")
      .replace(/["']/g, "")
      .replace(/^__/, "")
      .replace(/_[a-f0-9]{6,}$/i, "")
      .replace(/ Fallback$/i, "")
      .replace(/_/g, " ")
      .trim()
      .toLowerCase();
  const out: Measured[] = [];
  const all = root.querySelectorAll<HTMLElement | SVGElement>("*");
  for (const el of all) {
    if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0)
      continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const tag = el.tagName.toLowerCase();
    let text = "";
    const range = document.createRange();
    let textRect: DOMRect | null = null;
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
      text += node.textContent;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      textRect = textRect
        ? new DOMRect(
            Math.min(textRect.left, r.left),
            Math.min(textRect.top, r.top),
            Math.max(textRect.right, r.right) - Math.min(textRect.left, r.left),
            Math.max(textRect.bottom, r.bottom) - Math.min(textRect.top, r.top),
          )
        : r;
    }
    text = text.replace(/\s+/g, " ").trim();
    const position = (r: DOMRect) => ({
      x: Math.round(r.left + window.scrollX),
      y: Math.round(r.top + window.scrollY),
      w: Math.round(r.width),
      h: Math.round(r.height),
    });
    if (text && textRect && textRect.width >= 2) {
      out.push({
        kind: "text",
        tag,
        text,
        ...position(textRect),
        style: {
          fontFamily: family(style.fontFamily),
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          color: rgba(style.color),
        },
      });
    }
    const background = rgba(style.backgroundColor);
    const filled =
      background !== "transparent" ||
      style.backgroundImage !== "none" ||
      style.boxShadow !== "none" ||
      Number.parseFloat(style.borderTopWidth) > 0;
    const media = tag === "img" || tag === "svg" || tag === "canvas" || tag === "video";
    if ((filled && rect.width >= 16 && rect.height >= 16) || media) {
      out.push({
        kind: media ? "media" : "box",
        tag,
        text: "",
        ...position(rect),
        style: media
          ? { objectFit: style.objectFit, borderRadius: style.borderRadius }
          : {
              backgroundColor: background,
              borderRadius: style.borderRadius,
              boxShadow: style.boxShadow,
              padding: style.padding,
              gap: style.gap,
              border:
                Number.parseFloat(style.borderTopWidth) > 0
                  ? `${style.borderTopWidth} ${rgba(style.borderTopColor)}`
                  : "none",
            },
      });
    }
  }
  return out;
}
