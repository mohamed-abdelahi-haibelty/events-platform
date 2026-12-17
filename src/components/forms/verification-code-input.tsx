"use client";

import { type ComponentProps, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { AUTH } from "@/lib/config";

type CodeInputProps = Pick<
  ComponentProps<typeof Input>,
  "id" | "name" | "aria-invalid" | "aria-describedby"
> & {
  "data-field": string;
  /**
   * Sends the form the first time the code is complete (typed, pasted or autofilled).
   * Later corrections are sent with the button, so edits never spend attempts.
   */
  autoSubmit?: boolean;
};

/** One native field keeps selection, autofill and keyboard editing in digit order. */
export function VerificationCodeInput({ autoSubmit = false, ...props }: CodeInputProps) {
  const [value, setValue] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const submitted = useRef(false);
  const invalid = Boolean(props["aria-invalid"]);
  // The boxes show a refusal until the person edits the refused digits.
  const [refusal, setRefusal] = useState({ invalid, value: invalid ? value : null });
  if (refusal.invalid !== invalid) setRefusal({ invalid, value: invalid ? value : null });
  const showRefusal = invalid && refusal.value === value;

  // This field mounts only after the user successfully requests a code.
  useEffect(() => {
    input.current?.focus();
  }, []);

  // A refused code is selected whole, so typing the right one replaces it.
  useEffect(() => {
    if (invalid) input.current?.select();
  }, [invalid]);

  // Runs after the commit, so the form reads the complete value.
  useEffect(() => {
    if (!autoSubmit || submitted.current || value.length !== AUTH.codeLength) return;
    submitted.current = true;
    input.current?.form?.requestSubmit();
  }, [autoSubmit, value]);

  useLayoutEffect(() => {
    if (caret.current === null) return;
    input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  function update(next: string, position: number) {
    caret.current = position;
    setValue(next);
    setActive(Math.min(position, AUTH.codeLength - 1));
    if (next === value) input.current?.setSelectionRange(position, position);
  }

  return (
    <div className="relative" dir="ltr">
      <div
        aria-hidden="true"
        key={showRefusal ? "refused" : "open"}
        className={`grid grid-cols-6 gap-2 ${showRefusal ? "motion-safe:animate-shake" : ""}`}
      >
        {Array.from({ length: AUTH.codeLength }, (_, index) => (
          <span
            key={index}
            className={`relative flex h-16 items-center justify-center rounded-sm font-display text-h1 tabular-nums transition-colors ${
              showRefusal
                ? "bg-destructive/10 text-destructive ring-2 ring-destructive"
                : active === index
                  ? "bg-accent"
                  : "bg-input"
            }`}
          >
            {value[index]}
            {active === index ? (
              <span
                className={`rounded-full bg-primary motion-safe:animate-pulse ${value[index] ? "absolute bottom-2 h-0.5 w-4" : "h-6 w-0.5"}`}
              />
            ) : null}
          </span>
        ))}
      </div>
      <Input
        {...props}
        ref={input}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={AUTH.codeLength}
        dir="ltr"
        value={value}
        onFocus={(event) =>
          setActive(
            Math.min(event.currentTarget.selectionStart ?? value.length, AUTH.codeLength - 1),
          )
        }
        onBlur={() => setActive(null)}
        onSelect={(event) =>
          setActive(
            Math.min(event.currentTarget.selectionStart ?? value.length, AUTH.codeLength - 1),
          )
        }
        onClick={(event) => {
          const field = event.currentTarget;
          if (event.detail > 1 || field.selectionStart !== field.selectionEnd) return;
          const bounds = field.getBoundingClientRect();
          const slot = Math.floor(((event.clientX - bounds.x) / bounds.width) * AUTH.codeLength);
          const position = Math.min(Math.max(slot, 0), value.length);
          field.setSelectionRange(position, Math.min(position + 1, value.length));
          setActive(Math.min(position, AUTH.codeLength - 1));
        }}
        onChange={(event) => {
          const raw = event.currentTarget.value;
          const position = raw.slice(0, event.currentTarget.selectionStart ?? raw.length);
          update(
            raw.replace(/\D/g, "").slice(0, AUTH.codeLength),
            position.replace(/\D/g, "").length,
          );
        }}
        onPaste={(event) => {
          event.preventDefault();
          const digits = event.clipboardData
            .getData("text/plain")
            .replace(/\D/g, "")
            .slice(0, AUTH.codeLength);
          if (!digits) return;
          // A complete email code replaces the field; partial pastes edit the selection.
          if (digits.length === AUTH.codeLength) {
            update(digits, AUTH.codeLength);
            return;
          }
          const start = event.currentTarget.selectionStart ?? value.length;
          const end = event.currentTarget.selectionEnd ?? start;
          const next = `${value.slice(0, start)}${digits}${value.slice(end)}`.slice(
            0,
            AUTH.codeLength,
          );
          update(next, Math.min(start + digits.length, next.length));
        }}
        className="absolute inset-0 h-full opacity-0"
      />
    </div>
  );
}
