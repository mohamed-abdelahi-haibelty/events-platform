// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, test, vi } from "vitest";

import fr from "@/messages/fr.json";
import { ScanResult, type VisibleScanResult } from "./scan-result";

afterEach(() => vi.useRealTimers());

function show(result: VisibleScanResult, onContinue: () => void) {
  render(
    <NextIntlClientProvider
      locale="fr"
      timeZone="UTC"
      messages={{ scanner: fr.scanner, checkIn: { method: fr.checkIn.method } }}
    >
      <ScanResult result={result} day={2} dayCount={3} timeZone="UTC" onContinue={onContinue} />
    </NextIntlClientProvider>,
  );
}

test("a valid result announces the name and day, then returns to scanning", () => {
  vi.useFakeTimers();
  const onContinue = vi.fn();
  show({ outcome: "valid", name: "Aïcha Ba", present: 2, registered: 10, total: 4 }, onContinue);
  expect(screen.getByRole("status")).toHaveTextContent("Entrée validée");
  expect(screen.getByRole("status")).toHaveTextContent("Aïcha Ba");
  expect(screen.getByRole("status")).toHaveTextContent("Jour 2 sur 3");
  act(() => vi.advanceTimersByTime(3000));
  expect(onContinue).toHaveBeenCalledOnce();
});

test("a used card shows its first validation method and waits for a tap", () => {
  vi.useFakeTimers();
  const onContinue = vi.fn();
  show(
    {
      outcome: "already_used",
      code: "QR_ALREADY_USED",
      method: "manual",
      at: "2026-11-21T10:00:00Z",
    },
    onContinue,
  );
  expect(screen.getByRole("status")).toHaveTextContent(/Déjà utilisé.*10:00.*manuel/);
  act(() => vi.advanceTimersByTime(3000));
  expect(onContinue).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Scanner le suivant" })).toBeEnabled();
});
