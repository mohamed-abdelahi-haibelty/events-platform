// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { captureInstallPrompt, takeInstallPrompt } from "@/lib/pwa/install-prompt";
import { NativeInstallSheet } from "./native-install-sheet";

const labels = {
  title: "Installer l’application",
  description: "Gardez votre carte à portée de main.",
  install: "Installer",
  dismiss: "Plus tard",
  close: "Fermer",
};

describe("NativeInstallSheet", () => {
  afterEach(cleanup);

  it.each(["accepted", "dismissed"] as const)(
    "reports a saved prompt's %s result",
    async (outcome) => {
      const stop = captureInstallPrompt();
      try {
        const prompt = vi.fn().mockResolvedValue(undefined);
        window.dispatchEvent(
          Object.assign(new Event("beforeinstallprompt"), {
            prompt,
            userChoice: Promise.resolve({ outcome }),
          }),
        );
        const onOutcome = vi.fn();
        render(<NativeInstallSheet labels={labels} onOutcome={onOutcome} />);
        fireEvent.click(await screen.findByRole("button", { name: labels.install }));
        expect(prompt).toHaveBeenCalledOnce();
        await waitFor(() => expect(onOutcome).toHaveBeenCalledExactlyOnceWith(outcome));
        expect(takeInstallPrompt()).toBeNull();
      } finally {
        stop();
      }
    },
  );
});
