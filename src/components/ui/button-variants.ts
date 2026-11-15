import { cva } from "class-variance-authority";

// Kept apart from button.tsx: importing that module from a Server Component also ships
// the Base UI Button client component (~10 kB gzip) to every page that only needs
// these class names for a link.
/**
 * Pill buttons. Height and type belong to the variant (design: default 54px display
 * 17/800, secondary and destructive 48px, ghost 44px, icon 44×44 radius 14).
 * To style a link as a button, apply `buttonVariants()` to the link itself.
 */
export const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap transition-[translate,scale,opacity] duration-180 ease-out-soft outline-none select-none hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-97 disabled:pointer-events-none disabled:opacity-40 data-disabled:pointer-events-none data-disabled:opacity-40 aria-invalid:ring-2 aria-invalid:ring-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5",
  {
    variants: {
      variant: {
        default:
          "h-13.5 rounded-full bg-primary px-6 font-display text-[17px] font-extrabold text-primary-foreground",
        secondary:
          "h-12 rounded-full bg-secondary px-5 text-sm font-bold text-secondary-foreground",
        ghost: "h-11 rounded-full bg-transparent px-4 text-sm font-semibold text-foreground",
        destructive:
          "h-12 rounded-full bg-destructive px-5 text-sm font-bold text-destructive-foreground",
        icon: "size-11 rounded-sm bg-card text-foreground [&_svg]:stroke-[2.2] [&_svg:not([class*='size-'])]:size-5",
      },
      /** `md` is the 48px, sans 14/700 size (e.g. the ink button of an empty state). */
      size: {
        default: "",
        md: "h-12 px-5 font-sans text-sm font-bold",
      },
      width: {
        auto: "",
        full: "w-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      width: "auto",
    },
  },
);
