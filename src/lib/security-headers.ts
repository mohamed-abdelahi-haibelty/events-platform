const turnstile = "https://challenges.cloudflare.com";
const cloudinaryImages = "https://res.cloudinary.com";
const cloudinaryUpload = "https://api.cloudinary.com";

export function documentCsp(options: {
  development: boolean;
  sentryDsn: string | undefined;
  posthogHost: string | undefined;
  nonce?: string;
}) {
  const monitoring = [options.sentryDsn, options.posthogHost].flatMap((url) =>
    url ? [new URL(url).origin] : [],
  );
  const development = options.development ? " 'unsafe-eval'" : "";
  const scripts = options.nonce ? `'nonce-${options.nonce}' 'strict-dynamic'` : "'unsafe-inline'";
  return [
    "default-src 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    // The Next.js prerendered shell contains inline bootstrap scripts.
    `script-src 'self' ${scripts} ${turnstile}${development}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${cloudinaryImages}`,
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    `frame-src ${turnstile}`,
    `connect-src ${["'self'", cloudinaryUpload, cloudinaryImages, turnstile, ...monitoring].join(" ")}`,
  ].join("; ");
}

export const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
];
