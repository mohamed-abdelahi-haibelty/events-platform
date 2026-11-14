"use client";

import { CopyIcon, Share2Icon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from "react";

import { reportAnalyticsClick } from "./event-analytics";

export const SHARE_PANEL_ID = "share";

type Target = { channel: string; href: string; label: string };

type Props = {
  title: string;
  /** Shared URLs, built on the server (canonical URL plus their `utm_source`). */
  nativeUrl: string;
  copyUrl: string;
  targets: Target[];
  labels: { button: string; title: string; copy: string; copied: string; close: string };
  /** Server-built classes: class helpers would add a merging library to this island. */
  classes: { trigger: string; target: string; copy: string; close: string };
};

/**
 * Share button. Uses the Web Share API where the device has it; otherwise (and
 * without JavaScript, through its `#share` link) a sheet with WhatsApp, the other
 * targets and the link to copy.
 */
export function ShareSheet({ title, nativeUrl, copyUrl, targets, labels, classes }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const triggerRef = useRef<HTMLAnchorElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function show() {
    setCopied(false);
    setOpen(true);
    requestAnimationFrame(() => titleRef.current?.focus());
  }

  function hide() {
    setOpen(false);
    if (window.location.hash === `#${SHARE_PANEL_ID}`)
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    triggerRef.current?.focus();
  }

  // Opened through its `#share` link before this island hydrated (slow networks), or by
  // a later hash change: adopt it, so Escape, the overlay and focus behave the same.
  useEffect(() => {
    function adopt() {
      if (window.location.hash !== `#${SHARE_PANEL_ID}`) return;
      setOpen(true);
      requestAnimationFrame(() => titleRef.current?.focus());
    }
    adopt();
    window.addEventListener("hashchange", adopt);
    return () => window.removeEventListener("hashchange", adopt);
  }, []);

  async function onTrigger(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (typeof navigator.share !== "function") return show();
    try {
      await navigator.share({ title, url: nativeUrl });
      void import("@/lib/analytics/track").then(({ track }) =>
        track("event_shared", { channel: "native" }),
      );
    } catch (error) {
      // The reader closed the system sheet: nothing to do. Any other failure falls back.
      if (error instanceof DOMException && error.name === "AbortError") return;
      show();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyUrl);
      setCopied(true);
      void import("@/lib/analytics/track").then(({ track }) =>
        track("event_shared", { channel: "copy" }),
      );
    } catch {
      // No clipboard permission: select the link so the reader can copy it by hand.
      inputRef.current?.select();
    }
  }

  // Escape closes the open sheet wherever focus is (it may not have reached the panel).
  const onEscape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key === "Escape") hide();
  });
  useEffect(() => {
    if (!open) return;
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [open]);

  return (
    <>
      <a
        ref={triggerRef}
        href={`#${SHARE_PANEL_ID}`}
        aria-controls={SHARE_PANEL_ID}
        onClick={(event) => void onTrigger(event)}
        className={classes.trigger}
      >
        <Share2Icon aria-hidden />
        {labels.button}
      </a>
      {open ? (
        <div aria-hidden onClick={hide} className="fixed inset-0 z-50 bg-foreground/40" />
      ) : null}
      <div
        id={SHARE_PANEL_ID}
        data-open={open ? "" : undefined}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-labelledby={`${SHARE_PANEL_ID}-title`}
        className="fixed inset-x-0 bottom-0 z-50 hidden max-h-[88dvh] flex-col gap-3 overflow-y-auto rounded-t-xl bg-card p-4 pb-6 shadow-popover target:flex md:inset-x-auto md:start-1/2 md:top-1/2 md:bottom-auto md:w-md md:-translate-y-1/2 md:rounded-xl md:ltr:-translate-x-1/2 md:rtl:translate-x-1/2 data-open:flex"
      >
        <span aria-hidden className="mx-auto h-1 w-9 shrink-0 rounded-full bg-muted md:hidden" />
        <div className="flex items-center justify-between gap-3">
          <h2
            ref={titleRef}
            id={`${SHARE_PANEL_ID}-title`}
            tabIndex={-1}
            className="font-display text-h2 outline-none"
          >
            {labels.title}
          </h2>
          <a
            href="#"
            aria-label={labels.close}
            onClick={(event) => {
              event.preventDefault();
              hide();
            }}
            className={classes.close}
          >
            <XIcon aria-hidden />
          </a>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {targets.map((target) => (
            <li key={target.channel}>
              <a
                href={target.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => reportAnalyticsClick(`share:${target.channel}`)}
                className={classes.target}
              >
                {target.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 rounded-sm bg-muted p-1.5 ps-3">
          <input
            ref={inputRef}
            readOnly
            value={copyUrl}
            aria-label={labels.copy}
            dir="ltr"
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 bg-transparent text-small outline-none"
          />
          <button type="button" onClick={() => void copy()} className={classes.copy}>
            <CopyIcon aria-hidden />
            {labels.copy}
          </button>
        </div>
        <p role="status" className="min-h-5 text-small font-semibold">
          {copied ? labels.copied : null}
        </p>
      </div>
    </>
  );
}
