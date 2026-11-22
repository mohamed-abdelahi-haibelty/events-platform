import { describe, expect, test } from "vitest";

import { toPlainLine, toPlainMessage } from "./plain-text";

describe("toPlainMessage", () => {
  test("keeps ordinary text, Arabic and line breaks", () => {
    expect(toPlainMessage("Bonjour,\nنود رعاية الحدث.\n\nMerci")).toBe(
      "Bonjour,\nنود رعاية الحدث.\n\nMerci",
    );
  });

  test("removes HTML tags but keeps their text", () => {
    expect(
      toPlainMessage('<b>Stand</b> <a href="https://x.example">ici</a><script>x</script>'),
    ).toBe("Stand icix");
  });

  test("keeps comparison signs that are not tags", () => {
    expect(toPlainMessage("budget < 5000 et > 1000")).toBe("budget < 5000 et > 1000");
  });

  test("normalises line endings, trims and collapses runs of blank lines", () => {
    expect(toPlainMessage("  a\r\nb\r\r\n\n\n\nc  ")).toBe("a\nb\n\nc");
  });

  test("drops control, zero-width and bidirectional override characters", () => {
    expect(toPlainMessage("a\u0000b\u0007c​d‮e⁦f﻿g\th")).toBe("abcdefg h");
  });

  test("keeps links as plain text", () => {
    expect(toPlainMessage("Voir https://sponsor.example/dossier")).toBe(
      "Voir https://sponsor.example/dossier",
    );
  });
});

describe("toPlainLine", () => {
  test("collapses all whitespace, line breaks included, into single spaces", () => {
    expect(toPlainLine("  Société\n  <i>Nour</i>\t SARL ")).toBe("Société Nour SARL");
  });
});
