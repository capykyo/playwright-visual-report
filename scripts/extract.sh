#!/usr/bin/env bash
# Usage: bash extract.sh <archive> <output-dir>
# Supports: .zip (containing tar.gz or playwright-report directly), .tar.gz, .zip direct
set -e

INPUT="$1"
OUTDIR="${2:-.}"

if [[ -z "$INPUT" ]]; then
  echo "Usage: bash extract.sh <archive> [output-dir]" >&2
  exit 1
fi

mkdir -p "$OUTDIR"

case "$INPUT" in
  *.zip)
    # Peek inside: if the zip contains a single .tar.gz, pipe-extract it
    INNER=$(unzip -l "$INPUT" | awk '/\.tar\.gz$/{print $4}' | head -1)
    if [[ -n "$INNER" ]]; then
      echo "Detected zip → tar.gz → playwright-report (inner: $INNER)"
      unzip -p "$INPUT" "$INNER" | tar -xzf - -C "$OUTDIR"
    else
      echo "Detected zip → playwright-report"
      unzip -o "$INPUT" -d "$OUTDIR"
    fi
    ;;
  *.tar.gz|*.tgz)
    echo "Detected tar.gz → playwright-report"
    tar -xzf "$INPUT" -C "$OUTDIR"
    ;;
  *)
    echo "Unsupported archive format: $INPUT" >&2
    exit 1
    ;;
esac

# Locate the playwright-report directory (handles nested paths)
REPORT_DIR=$(find "$OUTDIR" -maxdepth 3 -name "index.html" -path "*/playwright-report/*" \
  | head -1 | xargs dirname 2>/dev/null || true)

if [[ -z "$REPORT_DIR" ]]; then
  # Fallback: any directory named playwright-report
  REPORT_DIR=$(find "$OUTDIR" -maxdepth 3 -type d -name "playwright-report" | head -1 || true)
fi

if [[ -n "$REPORT_DIR" ]]; then
  echo "Extracted to: $REPORT_DIR"
else
  echo "Extracted to: $OUTDIR"
fi
