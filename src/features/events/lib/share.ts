/** Where an event was shared; also the `utm_source` of the shared link. */
export const SHARE_CHANNELS = [
  "native",
  "whatsapp",
  "copy",
  "telegram",
  "facebook",
  "x",
  "email",
] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number];

/**
 * The canonical event URL with only `utm_source` added. The page's canonical link stays
 * the bare URL, so the source never becomes part of the indexed address.
 */
export function withShareSource(canonicalUrl: string, channel: ShareChannel) {
  const url = new URL(canonicalUrl);
  url.search = "";
  url.searchParams.set("utm_source", channel);
  return url.toString();
}

/** Share links for each target; every value is percent-encoded by URLSearchParams. */
export function shareTargets(title: string, canonicalUrl: string) {
  const link = (base: string, params: Record<string, string>) => {
    const url = new URL(base);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  };
  const emailUrl = withShareSource(canonicalUrl, "email");
  return {
    whatsapp: link("https://wa.me/", {
      text: `${title}\n${withShareSource(canonicalUrl, "whatsapp")}`,
    }),
    telegram: link("https://t.me/share/url", {
      url: withShareSource(canonicalUrl, "telegram"),
      text: title,
    }),
    facebook: link("https://www.facebook.com/sharer/sharer.php", {
      u: withShareSource(canonicalUrl, "facebook"),
    }),
    x: link("https://x.com/intent/post", { text: title, url: withShareSource(canonicalUrl, "x") }),
    email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(emailUrl)}`,
  };
}
