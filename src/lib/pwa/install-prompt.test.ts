// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

import { captureInstallPrompt, onInstallPromptAvailable } from "./install-prompt";

it("keeps the browser's install prompt for later and hands it to late and early listeners", () => {
  const stop = captureInstallPrompt();
  const early = vi.fn();
  const unsubscribe = onInstallPromptAvailable(early);
  const event = new Event("beforeinstallprompt", { cancelable: true });
  window.dispatchEvent(event);

  expect(event.defaultPrevented).toBe(true);
  expect(early).toHaveBeenCalledWith(event);
  const late = vi.fn();
  onInstallPromptAvailable(late);
  expect(late).toHaveBeenCalledWith(event);

  window.dispatchEvent(new Event("appinstalled"));
  const afterInstall = vi.fn();
  onInstallPromptAvailable(afterInstall);
  expect(afterInstall).not.toHaveBeenCalled();
  unsubscribe();
  stop();
});
