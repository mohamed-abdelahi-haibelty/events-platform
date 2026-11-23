"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  SquareArrowUpIcon,
  SquarePlusIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { InAppBrowser } from "../lib/device";

export type GuideLabels = {
  iosSharePhone: string;
  iosShareTablet: string;
  iosAdd: string;
  iosConfirm: string;
  browserSafari: string;
  browserChrome: string;
  whatsapp: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  otherBrowser: string;
  copy: string;
  copied: string;
  copyFailed: string;
};

export function IosGuide({ labels, tablet }: { labels: GuideLabels; tablet: boolean }) {
  const Toolbar = (
    <div className="flex h-9 items-center justify-end rounded-md bg-card px-3 text-primary">
      <SquareArrowUpIcon aria-hidden className="size-5" />
    </div>
  );
  const share = tablet ? labels.iosShareTablet : labels.iosSharePhone;
  return (
    <ol className="grid gap-3 text-sm">
      <li className="grid gap-2">
        <div
          role="img"
          aria-label={share}
          className="relative mx-auto grid w-full max-w-52 gap-1 rounded-lg border bg-muted p-2"
          data-toolbar={tablet ? "top" : "bottom"}
        >
          {tablet ? Toolbar : null}
          <div className="flex h-9 items-center justify-end px-3 text-primary">
            {tablet ? <ArrowUpIcon aria-hidden /> : <ArrowDownIcon aria-hidden />}
          </div>
          {tablet ? null : Toolbar}
        </div>
        <span>{share}</span>
      </li>
      <li className="flex items-center gap-3">
        <SquarePlusIcon aria-hidden className="size-6 shrink-0 text-primary" />
        {labels.iosAdd}
      </li>
      <li className="flex items-center gap-3">
        <CheckIcon aria-hidden className="size-6 shrink-0 text-primary" />
        {labels.iosConfirm}
      </li>
    </ol>
  );
}

export function OpenInBrowserGuide({
  labels,
  browser,
  ios,
  href,
}: {
  labels: GuideLabels;
  browser: InAppBrowser;
  ios: boolean;
  href: string;
}) {
  const [status, setStatus] = useState<"copied" | "copyFailed" | null>(null);
  const [link, setLink] = useState("");
  async function copy() {
    const text = new URL(href, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setLink(text);
      setStatus("copyFailed");
    }
  }

  return (
    <div className="grid gap-3 text-sm">
      <p>{ios ? labels.browserSafari : labels.browserChrome}</p>
      <p>{labels[browser]}</p>
      <Button variant="secondary" onClick={copy}>
        {labels.copy}
      </Button>
      {status ? <p role="status">{labels[status]}</p> : null}
      {status === "copyFailed" ? (
        <input
          className="w-full rounded-md border p-2"
          dir="ltr"
          aria-label={labels.copy}
          readOnly
          value={link}
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : null}
    </div>
  );
}
