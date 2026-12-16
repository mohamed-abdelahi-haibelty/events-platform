"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/** Copies one value (an address, a number). The label changes to say it worked. */
export function CopyButton({
  value,
  label,
  copiedLabel,
}: {
  value: string;
  /** "Copier l'adresse e-mail". */
  label: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard permission: the value is on the page to select by hand.
    }
  }
  return (
    <>
      <Button
        type="button"
        variant="icon"
        onClick={() => void copy()}
        aria-label={label}
        title={label}
        className="bg-muted"
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </Button>
      <span role="status" className="sr-only">
        {copied ? copiedLabel : null}
      </span>
    </>
  );
}
