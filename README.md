# playwright-visual-report

A Claude Code skill that extracts nested Playwright report archives and generates a fully self-contained single-file HTML visual report — ready to deploy as GitHub Pages.

## Features

- **Multi-layer extraction** — handles `.zip → tar.gz → playwright-report/`, `.zip → playwright-report/`, `.tar.gz → playwright-report/`
- **Deduplication** — one card per unique failing test case (removes multi-browser duplicates)
- **Self-contained HTML** — all screenshots base64-encoded inline; no external dependencies
- **Lazy loading** — `IntersectionObserver` decodes images on scroll; first paint is instant
- **Configurable categories** — default keywords tuned for SAP Charting; override with `--config`
- **GitHub Pages ready** — single `.html` file, push anywhere and it just works

## Usage as Claude Code Skill

### Install

```bash
# In your project directory
git clone https://github.com/<your-org>/playwright-visual-report .claude/skills/playwright-visual-report
```

### Invoke

```
/playwright-visual-report path/to/playwright-report-merged.zip
/playwright-visual-report path/to/report.zip ./output --title "Sprint 42 Visual Diff"
/playwright-visual-report path/to/report.zip ./output --config ./my-categories.json
```

## Standalone Usage

```bash
# Step 1: extract
bash scripts/extract.sh path/to/playwright-report-merged.zip ./playwright-report

# Step 2: generate report
node scripts/gen-visual-report.js ./playwright-report
# → ./playwright-report/visual-report.html  (~20 MB, self-contained)
```

## Custom Categories Config

```json
[
  { "id": "login",  "label": "Login Flow",  "color": "#f59e0b", "keywords": ["login", "auth", "signin"] },
  { "id": "other",  "label": "Other",       "color": "#94a3b8", "keywords": [] }
]
```

Pass via `--config path/to/categories.json`. The last entry with `"id": "other"` is the fallback.

## Output

| Metric | Example |
|--------|---------|
| File size | ~20 MB (255 failures, 727 images) |
| First paint | < 1s (lazy loading) |
| Deploy target | GitHub Pages, any static host |

## Requirements

- Node.js ≥ 16
- bash (Git Bash / WSL / macOS / Linux)
- No npm dependencies
