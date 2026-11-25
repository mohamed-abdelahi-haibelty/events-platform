// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { APP_NAME } from "@/lib/config";

import { BrandLogo } from "./brand-logo";

describe("BrandLogo", () => {
  it("names the header logo once, by its wordmark", () => {
    const { container } = render(<BrandLogo label={APP_NAME} />);
    const [logo, ...others] = screen.getAllByRole("img");
    expect(others).toHaveLength(0);
    expect(logo).toHaveAccessibleName("Events.mr");
    expect(logo?.getAttribute("fill")).toBe("currentColor");
    expect(logo?.getAttribute("height")).toBe("19");
    expect(Number(logo?.getAttribute("width"))).toBeGreaterThanOrEqual(90);
    expect(container.querySelector("text")).toBeNull();
  });
});
