import Image from "next/image";
import { cn } from "@/lib/utils";

import { deliveryUrl, imageSource } from "@/lib/cloudinary/url";
import type { VariantFamily } from "@/lib/cloudinary/variants";

const ASPECT = {
  cover: "aspect-video",
  logo: "aspect-square",
  artwork: "aspect-video",
  plate: "",
} as const;

type Props = {
  family: VariantFamily;
  publicId: string;
  /** Required: describe the image, or pass "" when it is decorative. */
  alt: string;
  /** Required: how wide the image is shown, so only the fitting fixed width is downloaded. */
  sizes: string;
  /** The page's LCP image only: preloaded and fetched first. */
  priority?: boolean;
  className?: string;
};

/**
 * Every content image: next/image through the Cloudinary loader (fixed variants,
 * automatic format and quality), a reserved aspect ratio, and for covers a tiny
 * blurred placeholder while the real image loads.
 */
export function CloudImage({ family, publicId, alt, sizes, priority = false, className }: Props) {
  const placeholder = family === "cover" ? deliveryUrl("cover_lqip", publicId) : null;
  return (
    <span
      className={cn(
        "relative block overflow-hidden",
        ASPECT[family],
        family === "logo" ? "bg-white" : "bg-muted",
        className,
      )}
    >
      {placeholder ? (
        <span
          aria-hidden
          data-slot="placeholder"
          className="absolute inset-0 scale-110 bg-cover bg-center blur-lg"
          style={{ backgroundImage: `url("${placeholder}")` }}
        />
      ) : null}
      <Image
        src={imageSource(family, publicId)}
        alt={alt}
        sizes={sizes}
        fill
        className={family === "logo" ? "object-contain" : "object-cover"}
        {...(priority ? { preload: true, loading: "eager", fetchPriority: "high" } : {})}
      />
    </span>
  );
}
