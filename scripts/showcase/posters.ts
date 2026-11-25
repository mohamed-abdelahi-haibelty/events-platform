/**
 * Poster covers for the showcase events: each event's own photo, a colour theme, its
 * title in French and Arabic, its dates and its place, drawn by a headless browser so the
 * Arabic text is shaped properly. Rendered at seed time, so the dates always match.
 * Fonts are macOS system fonts (Avenir Next Condensed, SF Arabic); another
 * system falls back to its own sans-serif fonts.
 */
import { readFile } from "node:fs/promises";

import { chromium } from "@playwright/test";

import { DEFAULT_TIME_ZONE } from "@/lib/config";

import type { ShowcaseEvent } from "./events";
import { SHOWCASE_ORGANIZERS } from "./organizers";
import { CITY_NAMES } from "./people";

type Theme = { tint: [string, string]; accent: string; bar: string; ink: string };

const THEMES = {
  music: { tint: ["#ff1f8f", "#7b2ff7"], accent: "#ffe14d", bar: "#ff2d8a", ink: "#1a0030" },
  comedy: { tint: ["#ff3d2e", "#ffb000"], accent: "#ffd23f", bar: "#ff3d2e", ink: "#2a0a00" },
  sport: { tint: ["#00e0a4", "#0066ff"], accent: "#c6ff00", bar: "#0057ff", ink: "#001a33" },
  food: { tint: ["#ff7a00", "#ff2d55"], accent: "#fff3b0", bar: "#ff5a1f", ink: "#3a1000" },
  tech: { tint: ["#00d1ff", "#8a2be2"], accent: "#00f0ff", bar: "#6c2bff", ink: "#05002e" },
} satisfies Record<string, Theme>;

function themeFor(spec: ShowcaseEvent): Theme {
  if (/comedy|improv|magic|circus|theater|quiz/.test(spec.cover)) return THEMES.comedy;
  if (spec.domain === "sport") return THEMES.sport;
  if (spec.domain === "technologie-numerique") return THEMES.tech;
  if (spec.domain === "tourisme-hotellerie") return THEMES.food;
  return THEMES.music;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c] ?? c);

function dates(start: Date, end: Date) {
  const part = (d: Date, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("fr-FR", { timeZone: DEFAULT_TIME_ZONE, ...o }).format(d);
  const month = (d: Date) => part(d, { month: "short" }).replace(".", "").toUpperCase();
  const [d1, d2] = [part(start, { day: "numeric" }), part(end, { day: "numeric" })];
  const sameDay = d1 === d2 && month(start) === month(end);
  const sameMonth = month(start) === month(end);
  const big = sameDay ? d1 : sameMonth ? `${d1}–${d2}` : `${d1} ${month(start)}`;
  const small = sameMonth
    ? `${month(start)} ${part(start, { year: "numeric" })}`
    : `→ ${d2} ${month(end)}`;
  const ar = new Intl.DateTimeFormat("ar", {
    timeZone: DEFAULT_TIME_ZONE,
    day: "numeric",
    month: "long",
  });
  return { big, small, ar: sameDay ? ar.format(start) : ar.formatRange(start, end) };
}

function html(spec: ShowcaseEvent, start: Date, end: Date, photo: string, layout: number) {
  const t = themeFor(spec);
  const d = dates(start, end);
  const arabicOnly = spec.arabicOnly ?? false;
  const city = CITY_NAMES[spec.city] ?? { fr: "En ligne", ar: "عبر الإنترنت" };
  const org = SHOWCASE_ORGANIZERS.find((o) => o.key === spec.organizer);
  const hour = `${spec.startHour}h`;
  const [main = "", sub = ""] = (arabicOnly ? spec.ar.title : spec.fr.title).split(" : ");
  const words = main.split(" ");
  const last = words.pop() ?? "";
  const title = `${esc(words.join(" "))} <em>${esc(last)}</em>`;
  const pre = arabicOnly ? (org?.name ?? "") : org ? `${org.name} présente` : "À ne pas manquer";
  const price = spec.entry === "free" ? "Entrée libre" : (spec.priceText ?? "").split(",")[0];
  const barLeft = arabicOnly
    ? `📍 ${esc(city.ar)}`
    : `📍 ${esc(spec.isOnline ? "En ligne" : `${spec.venue} · ${city.fr}`)}`;
  const barRight = arabicOnly ? `دخول مجاني · ${spec.startHour}:00` : esc(`${price} · ${hour}`);
  const arTitle = arabicOnly ? "" : (spec.ar.title.split(":")[0] ?? "").trim();
  const dir = arabicOnly ? "rtl" : "ltr";
  return `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}
body{width:1280px;height:720px;overflow:hidden;font-family:"Avenir Next Condensed","Arial Narrow",sans-serif;color:#fff}
.p{position:relative;width:1280px;height:720px;background:#111 url(${photo}) center/cover}
.tint{position:absolute;inset:0;background:linear-gradient(115deg,${t.tint[0]}cc,${t.tint[1]}55 55%,${t.tint[0]}66);mix-blend-mode:color}
.shade{position:absolute;inset:0;background:linear-gradient(0deg,rgba(8,0,24,.93) 0%,rgba(8,0,24,.55) 45%,rgba(8,0,24,0) 78%)}
.pre{position:absolute;top:34px;inset-inline-start:48px;font-weight:600;letter-spacing:6px;font-size:20px;text-transform:uppercase;opacity:.92}
.ar-top{position:absolute;top:28px;${arabicOnly ? "left" : "right"}:48px;font-family:"SF Arabic",sans-serif;font-weight:700;font-size:26px;direction:rtl}
.date{position:absolute;top:96px;${arabicOnly ? "left" : "right"}:48px;background:${t.accent};color:${t.ink};border-radius:18px;padding:12px 22px;text-align:center;transform:rotate(4deg);box-shadow:0 10px 30px rgba(0,0,0,.4)}
.date b{display:block;font-size:56px;font-weight:800;line-height:1;white-space:nowrap}
.date span{font-size:20px;font-weight:700;letter-spacing:3px}
.date i{display:block;font-style:normal;font-family:"SF Arabic",sans-serif;font-weight:700;font-size:20px;direction:rtl}
.t{position:absolute;inset-inline:48px;bottom:142px;height:330px;display:flex;flex-direction:column;justify-content:flex-end}
.t h1{font-weight:800;font-size:112px;line-height:.92;text-transform:uppercase;letter-spacing:-1px;text-shadow:0 6px 36px ${t.tint[0]}99;max-width:1000px}
.rtl .t h1,.t h1:lang(ar){font-family:"SF Arabic",sans-serif;font-weight:900;text-transform:none;line-height:1.25}
.t h1 em{font-style:normal;color:${t.accent}}
.t h2{font-weight:700;font-size:40px;margin-top:10px;max-width:1000px}
.ar{position:absolute;inset-inline:48px;bottom:68px;font-family:"SF Arabic",sans-serif;font-weight:800;font-size:44px;direction:rtl;text-align:${arabicOnly ? "right" : "left"};white-space:nowrap;overflow:hidden}
.bar{position:absolute;left:0;right:0;bottom:0;height:56px;background:${t.bar};display:flex;align-items:center;justify-content:space-between;padding:0 48px;font-weight:700;font-size:22px;letter-spacing:2px;text-transform:uppercase;gap:24px}
.bar span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* Layout 1: colour panel on the start side, photo on the other. */
.l1 .shade{background:linear-gradient(90deg,${t.tint[1]} 0%,${t.tint[1]}ee 40%,${t.tint[1]}00 66%)}
.l1 .t{inset-inline-end:520px}.l1 .t h1{font-size:96px}
/* Layout 2: framed, title centred. */
.l2 .frame{position:absolute;inset:22px 22px 78px;border:4px solid ${t.accent};border-radius:28px}
.l2 .t{align-items:center;text-align:center;inset-inline:120px}.l2 .t h1{max-width:none}
.l2 .ar{text-align:center}.l2 .date{top:84px;${arabicOnly ? "left" : "right"}:64px;transform:rotate(-5deg)}
.l2 .pre{top:46px;inset-inline-start:64px}.l2 .ar-top{display:none}
</style></head><body><div class="p l${layout}${arabicOnly ? " rtl" : ""}">
<div class="tint"></div><div class="shade"></div>${layout === 2 ? '<div class="frame"></div>' : ""}
<div class="pre">${esc(pre)}</div><div class="ar-top">${esc(city.ar)}</div>
<div class="date"><b>${esc(d.big)}</b><span>${esc(d.small)}</span><i>${esc(d.ar)}</i></div>
<div class="t"><h1${arabicOnly ? ' lang="ar"' : ""}>${title}</h1>${sub ? `<h2>${esc(sub)}</h2>` : ""}</div>
${arTitle ? `<div class="ar">${esc(arTitle)}</div>` : ""}
<div class="bar"><span>${barLeft}</span><span>${barRight}</span></div>
</div><script>
document.fonts.ready.then(()=>{const box=document.querySelector(".t"),h=box.querySelector("h1"),s=box.querySelector("h2");
let size=parseFloat(getComputedStyle(h).fontSize);
const tall=()=>h.offsetHeight+(s?s.offsetHeight+10:0)>box.clientHeight||h.scrollWidth>h.clientWidth;
while(tall()&&size>40){size-=4;h.style.fontSize=size+"px";if(s)s.style.fontSize=Math.max(26,size*.36)+"px";}
const a=document.querySelector(".ar");if(a){let z=46;while(a.scrollWidth>a.clientWidth&&z>24){z-=2;a.style.fontSize=z+"px";}}
document.body.dataset.ready="1";});
</script></body></html>`;
}

export type PosterJob = { spec: ShowcaseEvent; startsAt: Date; endsAt: Date };

/** Renders one 1600 × 900 JPEG poster per event, in order. */
export async function* renderPosters(jobs: PosterJob[], coversDir: string) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1.25,
    });
    for (const [i, job] of jobs.entries()) {
      const photo = `data:image/jpeg;base64,${(await readFile(`${coversDir}/${job.spec.cover}.jpg`)).toString("base64")}`;
      await page.setContent(html(job.spec, job.startsAt, job.endsAt, photo, i % 3));
      await page.waitForSelector("body[data-ready]");
      yield { key: job.spec.key, jpeg: await page.screenshot({ type: "jpeg", quality: 84 }) };
    }
  } finally {
    await browser.close();
  }
}
