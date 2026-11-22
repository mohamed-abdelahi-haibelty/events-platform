/**
 * Sponsor-written text is stored and shown as plain text: no markup, no invisible
 * characters that could disguise a link or reorder text, at most one blank line.
 */

// An HTML-like tag: "<" directly followed by a letter, "/" or "!" (so "a < b" stays).
const TAG = /<\/?[a-z!][^<>]*>/gi;
// C0/C1 controls except tab and line feed, zero-width characters, bidi embeddings,
// overrides and isolates, the byte-order mark.
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁠-⁩﻿]/g;

function strip(value: string) {
  return value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(TAG, "")
    .replace(INVISIBLE, "")
    .replace(/\t/g, " ");
}

/** A multi-line message: line breaks kept, trailing spaces and blank-line runs removed. */
export function toPlainMessage(value: string) {
  return strip(value)
    .split("\n")
    .map((line) => line.replace(/ +$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A one-line value (name, company): every whitespace run becomes one space. */
export function toPlainLine(value: string) {
  return strip(value).replace(/\s+/g, " ").trim();
}
