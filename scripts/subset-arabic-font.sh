#!/usr/bin/env bash
# Rebuilds the subset Thmanyah Sans files in src/fonts/thmanyah/ from the original
# files (kept in git history at commit 3de16cb) with fontTools' pyftsubset.
#
# Kept: Basic Latin, Latin-1, the Arabic block, general punctuation, euro/minus signs,
# and pyftsubset's default OpenType features (Arabic shaping, required and contextual
# ligatures, marks, kerning). Dropped: stylistic sets, swashes and alternates the
# browser never applies by default, other scripts and CFF hinting instructions (used
# only by hinting rasterizers such as Windows at small sizes; Android, iOS and macOS
# ignore them). Subroutines are inlined, which compresses better and keeps outlines
# unchanged. Rendered Arabic UI text is pixel-identical to the original files in
# Chromium (see docs/design-system.md). Medium (500) is not shipped: 500 renders in
# Regular, so Arabic pages need three files at first paint instead of four.
#
# Requires: python3 -m pip install fonttools brotli
set -euo pipefail

ORIGINAL_COMMIT=3de16cb
UNICODES="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+0600-06FF,U+200C-200F,U+2010-2027,U+2030,U+2039-203A,U+20AC,U+2122,U+2212"
dir="src/fonts/thmanyah"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

for weight in Light Regular Bold Black; do
  file="thmanyahsans-${weight}.woff2"
  git show "${ORIGINAL_COMMIT}:${dir}/${file}" > "${tmp}/${file}"
  pyftsubset "${tmp}/${file}" --unicodes="${UNICODES}" --desubroutinize --no-hinting --flavor=woff2 \
    --output-file="${dir}/${file}"
  echo "${file}: $(wc -c < "${tmp}/${file}") -> $(wc -c < "${dir}/${file}") bytes"
done
