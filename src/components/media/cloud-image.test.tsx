// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type * as NextImage from "next/image";
import { beforeEach, describe, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo");
});
vi.mock("next/image", async () => {
  const { getImageProps } = await vi.importActual<typeof NextImage>("next/image");
  const { default: loader } = await import("@/lib/cloudinary/loader");
  return {
    default: (props: Parameters<typeof getImageProps>[0]) => {
      const { props: img } = getImageProps({ ...props, loader });
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
      return <img {...img} />;
    },
  };
});

import { CloudImage } from "./cloud-image";

const ALT = "Affiche";
const LOGO = "Logo";

describe("CloudImage", () => {
  test("serves only fixed cover widths with a placeholder and lazy loading", () => {
    const { container } = render(
      <CloudImage family="cover" publicId="prod/event_cover/abc" alt={ALT} sizes="100vw" />,
    );
    const img = screen.getByRole("img", { name: ALT });
    const urls = (img.getAttribute("srcset") ?? "").split(", ").map((entry) => entry.split(" ")[0]);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of [...urls, img.getAttribute("src")])
      expect(url).toMatch(
        /^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/t_cover_(card|page|wide)\/f_auto\/prod\/event_cover\/abc$/,
      );
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("sizes", "100vw");
    expect(container.querySelector('[data-slot="placeholder"]')?.getAttribute("style")).toContain(
      "t_cover_lqip/f_auto/prod/event_cover/abc",
    );
    expect(container.firstElementChild).toHaveClass("aspect-video");
  });

  test("the LCP image is fetched first", () => {
    render(
      <CloudImage family="cover" publicId="prod/event_cover/abc" alt="" sizes="100vw" priority />,
    );
    const img = document.querySelector("img");
    expect(img).toHaveAttribute("fetchpriority", "high");
    expect(img).not.toHaveAttribute("loading", "lazy");
  });

  test("logos are square, contained and never a cover variant", () => {
    render(<CloudImage family="logo" publicId="prod/organizer_logo/l1" alt={LOGO} sizes="96px" />);
    const img = screen.getByRole("img", { name: LOGO });
    expect(img.getAttribute("src")).toMatch(/t_logo_(small|card)\/f_auto\//);
    expect(img).toHaveClass("object-contain");
  });
});
