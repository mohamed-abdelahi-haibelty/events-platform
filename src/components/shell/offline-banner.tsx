"use client";

import { WifiOffIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Whether the browser reports a network connection; online while rendering on the server. */
function useIsOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

type OfflineBannerProps = { title: string; message: string };

/**
 * Says plainly, at the top of every page, that the device is offline; disappears when
 * the connection returns. The live region is always present so the change is announced.
 */
export function OfflineBanner({ title, message }: OfflineBannerProps) {
  const isOnline = useIsOnline();

  return (
    <div role="status" aria-live="polite" className="sticky top-0 z-50">
      {isOnline ? null : (
        <p className="flex items-center justify-center gap-2 bg-warning px-4 py-2 text-small font-medium text-warning-foreground">
          <WifiOffIcon aria-hidden className="size-4 shrink-0 stroke-[2.2]" />
          <span>
            <strong className="font-bold">{title}</strong> · {message}
          </span>
        </p>
      )}
    </div>
  );
}
