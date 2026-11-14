/**
 * Media kinds and where each one lives in Cloudinary. Pure and browser-safe: the
 * uploader, the signing route, verification and the setup script share these rules.
 */
export const MEDIA_KINDS = [
  "event_cover",
  "organizer_logo",
  "card_artwork",
  "private_document",
] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** Kinds picked with the image uploader (public delivery, images only). */
export const IMAGE_KINDS = ["event_cover", "organizer_logo", "card_artwork"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

type KindRule = {
  /** Upload preset name, created by `scripts/cloudinary-setup.ts`. */
  preset: string;
  /** `upload` is public delivery; `authenticated` is reachable only by a signed link. */
  delivery: "upload" | "authenticated";
  /** Formats Cloudinary stores, as reported by its API. */
  formats: readonly string[];
  /** MIME types accepted from the browser before upload. */
  mimeTypes: readonly string[];
};

const IMAGE_FORMATS = ["jpg", "png", "webp"] as const;
const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const MEDIA_KIND_RULES: Record<MediaKind, KindRule> = {
  event_cover: {
    preset: "event_cover",
    delivery: "upload",
    formats: IMAGE_FORMATS,
    mimeTypes: IMAGE_MIME_TYPES,
  },
  organizer_logo: {
    preset: "organizer_logo",
    delivery: "upload",
    formats: IMAGE_FORMATS,
    mimeTypes: IMAGE_MIME_TYPES,
  },
  card_artwork: {
    preset: "card_artwork",
    delivery: "upload",
    formats: IMAGE_FORMATS,
    mimeTypes: IMAGE_MIME_TYPES,
  },
  private_document: {
    preset: "private_document",
    delivery: "authenticated",
    formats: [...IMAGE_FORMATS, "pdf"],
    mimeTypes: [...IMAGE_MIME_TYPES, "application/pdf"],
  },
};

export function isMediaKind(value: unknown): value is MediaKind {
  return typeof value === "string" && (MEDIA_KINDS as readonly string[]).includes(value);
}

export type AppEnv = "development" | "test" | "preview" | "production";
export const ENV_FOLDERS = ["prod", "preview", "dev"] as const;
export type EnvFolder = (typeof ENV_FOLDERS)[number];

/** One Cloudinary account, one top-level folder per environment. Tests share `dev/`. */
export function envFolder(appEnv: AppEnv): EnvFolder {
  switch (appEnv) {
    case "production":
      return "prod";
    case "preview":
      return "preview";
    case "development":
    case "test":
      return "dev";
    default: {
      const unreachable: never = appEnv;
      throw new Error(`Unknown environment ${String(unreachable)}`);
    }
  }
}

export function mediaFolder(appEnv: AppEnv, kind: MediaKind) {
  return `${envFolder(appEnv)}/${kind}`;
}

/**
 * Public IDs are `<env>/<kind>/<id>`: the preset prefixes the asset folder, and the id
 * is Cloudinary-generated (or a fixed seed name). Nothing else can reach a URL.
 */
const PUBLIC_ID =
  /^(prod|preview|dev)\/(event_cover|organizer_logo|card_artwork|private_document)\/[A-Za-z0-9_-]{1,100}$/;

export function parsePublicId(publicId: unknown) {
  if (typeof publicId !== "string") return null;
  const match = PUBLIC_ID.exec(publicId);
  if (!match) return null;
  return { envFolder: match[1] as EnvFolder, kind: match[2] as MediaKind };
}
