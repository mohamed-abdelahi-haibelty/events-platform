/**
 * "Chrome · Android": the browser and the system only, for the list of devices. The
 * full user agent is never stored.
 */
const BROWSERS: [RegExp, string][] = [
  [/Edg(A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/Android/, "Android"],
  [/iPhone|iPod/, "iPhone"],
  [/iPad/, "iPad"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux/, "Linux"],
];

const first = (entries: [RegExp, string][], userAgent: string) =>
  entries.find(([pattern]) => pattern.test(userAgent))?.[1];

export function deviceLabel(userAgent: string | null): string {
  const value = userAgent ?? "";
  const browser = first(BROWSERS, value) ?? "Browser";
  const system = first(SYSTEMS, value);
  return system ? `${browser} · ${system}` : browser;
}
