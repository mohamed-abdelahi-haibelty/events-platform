// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, test, vi } from "vitest";

import fr from "@/messages/fr.json";

import { type AttachedDocument, DocumentUploader } from "./document-uploader";
import type * as UploadClient from "./upload-client";

const client = vi.hoisted(() => ({
  uploadWithRetry: vi.fn(),
  prepareImage: vi.fn(),
}));
vi.mock("./upload-client", async (original) => ({
  ...(await original<typeof UploadClient>()),
  uploadWithRetry: client.uploadWithRetry,
  prepareImage: client.prepareImage,
}));
afterEach(() => vi.clearAllMocks());

const t = fr.media.documents;
const LABEL = "Justificatifs";

function renderUploader(value: AttachedDocument[] = []) {
  const onChange = vi.fn();
  const view = render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <DocumentUploader
        label={LABEL}
        hint="PDF"
        value={value}
        onChange={onChange}
        max={3}
        name="documents"
      />
    </NextIntlClientProvider>,
  );
  const input = view.container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input missing");
  return { onChange, input, view };
}
const pick = (input: HTMLInputElement, file: File) =>
  fireEvent.change(input, { target: { files: [file] } });

test("refuses a file type that is neither an image nor a PDF, without any request", () => {
  const { input, onChange } = renderUploader();
  pick(input, new File(["x"], "notes.docx", { type: "application/msword" }));
  expect(screen.getByRole("alert")).toHaveTextContent(fr.errors.FILE_TYPE_NOT_ALLOWED);
  expect(client.uploadWithRetry).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
});

test("sends a PDF as it is to the private folder and adds it to the list", async () => {
  client.uploadWithRetry.mockResolvedValue("dev/private_document/abc");
  const { input, onChange } = renderUploader();
  const pdf = new File(["%PDF-1.4"], "statuts.pdf", { type: "application/pdf" });
  pick(input, pdf);
  await waitFor(() =>
    expect(onChange).toHaveBeenCalledWith([
      { publicId: "dev/private_document/abc", name: "statuts.pdf" },
    ]),
  );
  expect(client.uploadWithRetry).toHaveBeenCalledWith(
    "private_document",
    pdf,
    expect.any(Function),
    expect.any(AbortSignal),
  );
  expect(client.prepareImage).not.toHaveBeenCalled();
});

test("photographed documents are re-encoded before upload", async () => {
  const prepared = new Blob(["jpeg"], { type: "image/jpeg" });
  client.prepareImage.mockResolvedValue(prepared);
  client.uploadWithRetry.mockResolvedValue("dev/private_document/photo");
  const { input } = renderUploader();
  pick(input, new File(["raw"], "id.png", { type: "image/png" }));
  await waitFor(() =>
    expect(client.uploadWithRetry).toHaveBeenCalledWith(
      "private_document",
      prepared,
      expect.any(Function),
      expect.any(AbortSignal),
    ),
  );
});

test("lists attached documents as hidden public IDs and stops offering more at the limit", () => {
  const documents = [1, 2, 3].map((n) => ({
    publicId: `dev/private_document/d${n}`,
    name: `doc-${n}.pdf`,
  }));
  const { view, onChange } = renderUploader(documents);
  expect(
    Array.from(view.container.querySelectorAll<HTMLInputElement>('input[name="documents"]')).map(
      (element) => element.value,
    ),
  ).toEqual(documents.map((document) => document.publicId));
  expect(screen.queryByRole("button", { name: t.add })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: `Retirer doc-2.pdf` }));
  expect(onChange).toHaveBeenCalledWith([documents[0], documents[2]]);
});
