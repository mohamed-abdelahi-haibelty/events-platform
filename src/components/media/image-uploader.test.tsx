// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { MEDIA } from "@/lib/config";
import ar from "@/messages/ar.json";
import fr from "@/messages/fr.json";

import { ImageUploader } from "./image-uploader";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo");
});

const fetchSpy = vi.fn();
const xhrSpy = vi.fn();
const bitmapSpy = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal("XMLHttpRequest", xhrSpy);
  vi.stubGlobal("createImageBitmap", bitmapSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const LABEL = "Couverture";

function renderUploader(
  messages: typeof fr = fr,
  locale: "fr" | "ar" = "fr",
  value: string | null = null,
) {
  const onChange = vi.fn();
  const view = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <ImageUploader
        kind="event_cover"
        label={LABEL}
        value={value}
        onChange={onChange}
        name="cover"
      />
    </NextIntlClientProvider>,
  );
  const input = view.container.querySelector<HTMLInputElement>('input[type="file"]:not([capture])');
  if (!input) throw new Error("file input missing");
  return { onChange, input, view };
}

function pick(input: HTMLInputElement, file: File) {
  fireEvent.change(input, { target: { files: [file] } });
}

describe("ImageUploader", () => {
  test("refuses a file over the size limit before any network call", async () => {
    const { input, onChange } = renderUploader();
    const big = new File(["x"], "photo.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: MEDIA.maxUploadBytes + 1 });
    pick(input, big);
    expect(await screen.findByRole("alert")).toHaveTextContent(fr.errors.FILE_TOO_LARGE);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(bitmapSpy).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  test.each([
    ["animation.gif", "image/gif"],
    ["scan.pdf", "application/pdf"],
    ["photo.heic", "image/heic"],
    ["page.svg", "image/svg+xml"],
    ["noext", ""],
  ])("refuses %s (%s) before any network call", async (name, type) => {
    const { input } = renderUploader(ar as unknown as typeof fr, "ar");
    pick(input, new File(["x"], name, { type }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.errors.FILE_TYPE_NOT_ALLOWED);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });

  test("offers picking and the camera, with an accept list limited to allowed images", () => {
    const { view } = renderUploader();
    expect(screen.getByRole("button", { name: fr.media.uploader.choose })).toBeEnabled();
    expect(screen.getByRole("button", { name: fr.media.uploader.camera })).toBeEnabled();
    const inputs = view.container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    expect([...inputs].map((i) => i.accept)).toEqual([
      "image/jpeg,image/png,image/webp",
      "image/jpeg,image/png,image/webp",
    ]);
    expect(inputs[1]?.getAttribute("capture")).toBe("environment");
    expect(screen.getByRole("group", { name: LABEL })).toHaveAccessibleDescription(
      "JPEG, PNG ou WebP, 5 Mo maximum.",
    );
  });

  test("a logo is picked from files only, and shows the host's placeholder while empty", () => {
    const view = render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <ImageUploader
          kind="organizer_logo"
          label={LABEL}
          value={null}
          onChange={vi.fn()}
          placeholder={<span data-testid="initials" />}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: fr.media.uploader.choose })).toBeEnabled();
    expect(screen.queryByRole("button", { name: fr.media.uploader.camera })).toBeNull();
    expect(view.container.querySelector("input[capture]")).toBeNull();
    expect(screen.getByTestId("initials")).toBeInTheDocument();
    expect(screen.queryByText(fr.media.uploader.empty)).toBeNull();
  });

  test("an existing image can be replaced or removed", () => {
    const { onChange, view } = renderUploader(fr, "fr", "dev/event_cover/abc");
    expect(view.container.querySelector<HTMLInputElement>('input[name="cover"]')?.value).toBe(
      "dev/event_cover/abc",
    );
    expect(screen.getByRole("img", { name: fr.media.uploader.previewAlt })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: fr.media.uploader.replace })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: fr.media.uploader.remove }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.getByRole("status")).toHaveTextContent(fr.media.uploader.removed);
  });
});
