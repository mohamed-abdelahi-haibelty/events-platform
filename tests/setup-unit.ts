import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// next/font only works through the Next.js compiler; components that attach a font
// variable get a stable stand-in class.
vi.mock("next/font/local", () => ({
  default: () => ({ className: "font-arabic-test", variable: "font-arabic-test", style: {} }),
}));

afterEach(() => {
  if (typeof document !== "undefined") cleanup();
});
