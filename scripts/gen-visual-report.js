#!/usr/bin/env node
/**
 * gen-visual-report.js
 * Usage: node gen-visual-report.js <playwright-report-dir> [options]
 *
 * Options:
 *   --dist <dir>             Output directory (default: <cwd>/test-visual-report-dist)
 *   --config <path>          Custom categories JSON config
 *   --title <string>         Report title
 */

const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

// ── CLI args ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
function getArg(flag) {
  const i = args.indexOf(flag);
  return i !== -1 ? args[i + 1] : null;
}

const REPORT_DIR = args.find(a => !a.startsWith('--')) || process.cwd();
const DIST_DIR   = getArg('--dist') || path.join(process.cwd(), 'test-visual-report-dist');
const OUTPUT     = path.join(DIST_DIR, 'index.html');
const CONFIG     = getArg('--config');
const TITLE      = getArg('--title') || 'Playwright Visual Test Report';

// ── Default categories (from gen-diff-report-v2.js) ──────────────────────────
const DEFAULT_CATEGORIES = [
  { id: 'unitformat',  label: 'UnitFormat / SI Precision',          color: '#f59e0b', keywords: ['unit', 'unitformat', 'unit.metric'] },
  { id: 'datalabel',   label: 'DataLabel',                          color: '#10b981', keywords: ['datalabel'] },
  { id: 'gridline',    label: 'Gridline / ZeroLine',                color: '#3b82f6', keywords: ['gridline', 'zeroline', 'configline'] },
  { id: 'timeaxis',    label: 'TimeAxis',                           color: '#8b5cf6', keywords: ['timeaxis', 'time axis'] },
  { id: 'cataxis',     label: 'CategoryAxis',                       color: '#06b6d4', keywords: ['categoryaxis', 'category'] },
  { id: 'valaxis',     label: 'ValueAxis / ReferenceLine',          color: '#64748b', keywords: ['valueaxis', 'allowdecimals', 'adjustscale', 'referenceline'] },
  { id: 'template',    label: 'Template / Theme',                   color: '#ec4899', keywords: ['template', 'highcontrast', 'lumira', 'ghost', 'fiori'] },
  { id: 'semantic',    label: 'Semantic Color & Pattern',           color: '#f97316', keywords: ['semantic'] },
  { id: 'colormap',    label: 'ColorMapping / Palette',             color: '#a855f7', keywords: ['colormapping', 'colorpalette', 'palette'] },
  { id: 'tooltip',     label: 'Tooltip',                            color: '#14b8a6', keywords: ['tooltip', 'tooltipwrapping'] },
  { id: 'legend',      label: 'Legend',                             color: '#f43f5e', keywords: ['legend'] },
  { id: 'interaction', label: 'Interaction (Select/Hover/Gesture)', color: '#0ea5e9', keywords: ['selection', 'selectionapi', 'hover', 'pan', 'pinch', 'zoom', 'gesture', 'lasso', 'keyboard', 'navigate', 'accessibility', 'acc.'] },
  { id: 'apiupdate',   label: 'API — Data Update',                  color: '#22c55e', keywords: ['api.update', 'test.api.update'] },
  { id: 'apigeneral',  label: 'API — Data / Property / Layout',     color: '#84cc16', keywords: ['api.data', 'api.feeding', 'propertyupdate', 'datashape', 'propertyzone'] },
  { id: 'stacked',     label: 'Stacked Chart',                      color: '#fb923c', keywords: ['stacked'] },
  { id: 'bubble',      label: 'Bubble Chart',                       color: '#e879f9', keywords: ['bubble'] },
  { id: 'waterfall',   label: 'Waterfall Chart',                    color: '#2dd4bf', keywords: ['waterfall'] },
  { id: 'bullet',      label: 'Bullet Chart',                       color: '#fbbf24', keywords: ['bullet'] },
  { id: 'combination', label: 'Combination Chart',                  color: '#60a5fa', keywords: ['combination', 'combinationex'] },
  { id: 'trendline',   label: 'TrendLine',                          color: '#c084fc', keywords: ['trendline'] },
  { id: 'other',       label: 'Other',                              color: '#94a3b8', keywords: [] },
];

const CATEGORIES = CONFIG
  ? JSON.parse(fs.readFileSync(CONFIG, 'utf8'))
  : DEFAULT_CATEGORIES;

// ── Classify ──────────────────────────────────────────────────────────────────
function classify(fileBase, testPath, testTitle) {
  const txt = (fileBase + ' ' + testPath + ' ' + testTitle).toLowerCase().replace(/[_.]/g, ' ');
  for (const cat of CATEGORIES) {
    if (cat.id === 'other') continue;
    if (cat.keywords.some(kw => txt.includes(kw))) return cat.id;
  }
  return 'other';
}

// ── Load report.json ──────────────────────────────────────────────────────────
function loadReport() {
  const jsonPath = path.join(REPORT_DIR, 'report.json');
  if (fs.existsSync(jsonPath)) {
    console.log('Reading report.json...');
    return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  }

  // Fallback: extract from index.html base64 zip
  const htmlPath = path.join(REPORT_DIR, 'index.html');
  if (!fs.existsSync(htmlPath)) {
    console.error('Neither report.json nor index.html found in:', REPORT_DIR);
    process.exit(1);
  }

  console.log('report.json not found, extracting from index.html...');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const startTag = '<script id="playwrightReportBase64" type="application/zip">';
  const si = html.indexOf(startTag);
  if (si === -1) {
    console.error('Could not find playwrightReportBase64 script tag in index.html');
    process.exit(1);
  }
  let b64 = html.substring(si + startTag.length, html.indexOf('</script>', si)).trim();
  b64 = b64.substring(b64.indexOf(',') + 1);
  const zipBuf = Buffer.from(b64, 'base64');
  return buildReportFromZip(zipBuf);
}

function buildReportFromZip(buf) {
  const jsonFiles = listZipFiles(buf).filter(f => f.endsWith('.json'));
  const files = [];
  for (const fn of jsonFiles) {
    const data = extractZipEntry(buf, fn);
    if (!data) continue;
    try {
      const json = JSON.parse(data.toString('utf8'));
      if (json.tests) files.push({ fileName: json.fileName || fn, tests: json.tests });
    } catch (e) { /* skip malformed */ }
  }
  return { files };
}

function listZipFiles(buf) {
  let eocd = buf.length - 22;
  while (!(buf[eocd] === 0x50 && buf[eocd+1] === 0x4b && buf[eocd+2] === 0x05 && buf[eocd+3] === 0x06)) eocd--;
  const cdOffset   = buf.readUInt32LE(eocd + 16);
  const numEntries = buf.readUInt16LE(eocd + 10);
  let pos = cdOffset;
  const names = [];
  for (let i = 0; i < numEntries; i++) {
    const fnLen      = buf.readUInt16LE(pos + 28);
    const extraLen   = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    names.push(buf.toString('utf8', pos + 46, pos + 46 + fnLen));
    pos += 46 + fnLen + extraLen + commentLen;
  }
  return names;
}

function extractZipEntry(buf, target) {
  let pos = 0;
  while (pos < buf.length - 4) {
    if (buf.readUInt32LE(pos) !== 0x04034b50) { pos++; continue; }
    const method    = buf.readUInt16LE(pos + 8);
    const compSize  = buf.readUInt32LE(pos + 18);
    const fnLen     = buf.readUInt16LE(pos + 26);
    const extLen    = buf.readUInt16LE(pos + 28);
    const fn        = buf.toString('utf8', pos + 30, pos + 30 + fnLen);
    const dataStart = pos + 30 + fnLen + extLen;
    if (fn === target) {
      const compressed = buf.slice(dataStart, dataStart + compSize);
      return method === 0 ? compressed : zlib.inflateRawSync(compressed);
    }
    pos = dataStart + compSize;
  }
  return null;
}

// ── Collect deduplicated failed tests ─────────────────────────────────────────
function collectTests(report) {
  const seen = new Set();
  const tests = [];
  for (const file of report.files) {
    for (const test of file.tests) {
      if (test.outcome !== 'unexpected') continue;
      const key = file.fileName + '|' + test.title;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const result of (test.results || [])) {
        const atts     = result.attachments || [];
        const expected = atts.find(a => a.name.endsWith('-expected.png'));
        const actual   = atts.find(a => a.name.endsWith('-actual.png'));
        const diff     = atts.find(a => a.name.endsWith('-diff.png'));
        if (expected && actual) {
          const fileBase = path.basename(file.fileName);
          const testPath = (test.path || []).join(' > ');
          tests.push({
            file:     fileBase,
            title:    test.title,
            path:     testPath,
            expected: expected.path,
            actual:   actual.path,
            diff:     diff ? diff.path : null,
            category: classify(fileBase, testPath, test.title),
          });
          break;
        }
      }
    }
  }
  return tests;
}

// ── Base64 encode images ───────────────────────────────────────────────────────
function encodeImages(tests) {
  const cache = new Map();
  let missing = 0;

  function encode(relPath) {
    if (!relPath) return null;
    if (cache.has(relPath)) return cache.get(relPath);
    const abs = path.join(REPORT_DIR, relPath);
    if (!fs.existsSync(abs)) { missing++; cache.set(relPath, null); return null; }
    const b64 = 'data:image/png;base64,' + fs.readFileSync(abs).toString('base64');
    cache.set(relPath, b64);
    return b64;
  }

  const encoded = tests.map(t => ({
    ...t,
    expected: encode(t.expected),
    actual:   encode(t.actual),
    diff:     encode(t.diff),
  })).filter(t => t.expected && t.actual);

  if (missing > 0) console.warn(`Warning: ${missing} image(s) not found, skipped.`);
  console.log(`Encoded ${cache.size} unique images.`);
  return encoded;
}

// ── Build category stats ──────────────────────────────────────────────────────
function buildCatMap(tests) {
  const catMap = {};
  for (const cat of CATEGORIES) catMap[cat.id] = { ...cat, count: 0 };
  for (const t of tests) catMap[t.category].count++;
  return catMap;
}

// ── HTML generation ───────────────────────────────────────────────────────────
function renderSummaryRows(tests, catMap) {
  const total = tests.length;
  return CATEGORIES
    .filter(c => catMap[c.id].count > 0)
    .sort((a, b) => catMap[b.id].count - catMap[a.id].count)
    .map(c => {
      const cnt = catMap[c.id].count;
      const pct = (cnt / total * 100).toFixed(1);
      return [
        `<tr data-cat="${c.id}" onclick="filterByCat(this)" title="Click to filter">`,
        `  <td><span class="dot" style="background:${c.color}"></span>${c.label}</td>`,
        `  <td class="num">${cnt}</td>`,
        `  <td class="num pct">${pct}%</td>`,
        `  <td><div class="bar-cell"><div class="bar-fill" style="width:${pct}%;background:${c.color}"></div></div></td>`,
        `</tr>`,
      ].join('\n');
    }).join('\n');
}

function renderCard(t, catMap) {
  const cat = catMap[t.category];
  const diffCol = t.diff
    ? `<div class="col"><div class="lbl diff">Diff</div><img class="lazy" data-src="${t.diff}" alt="diff"></div>`
    : '';
  return `<div class="card" data-file="${t.file}" data-cat="${t.category}">
  <div class="card-hd">
    <span class="file-tag">${t.file}</span>
    <span class="cat-badge" style="background:${cat.color}22;color:${cat.color};border:1px solid ${cat.color}55">${cat.label}</span>
    <span class="test-title">${t.path ? t.path + ' › ' : ''}${t.title}</span>
  </div>
  <div class="imgs">
    <div class="col"><div class="lbl exp">Expected</div><img class="lazy" data-src="${t.expected}" alt="expected"></div>
    <div class="col"><div class="lbl act">Actual</div><img class="lazy" data-src="${t.actual}" alt="actual"></div>
    ${diffCol}
  </div>
</div>`;
}

function generateHTML(tests, catMap) {
  const totalFiles = [...new Set(tests.map(t => t.file))].length;

  const fileOptions = [...new Set(tests.map(t => t.file))].sort()
    .map(f => `<option value="${f}">${f}</option>`).join('\n');

  const catOptions = CATEGORIES
    .filter(c => catMap[c.id].count > 0)
    .sort((a, b) => catMap[b.id].count - catMap[a.id].count)
    .map(c => `<option value="${c.id}">${c.label} (${catMap[c.id].count})</option>`).join('\n');

  const summaryRows = renderSummaryRows(tests, catMap);
  const cards = tests.map(t => renderCard(t, catMap)).join('\n');
  const generated = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${TITLE}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#0f1117;color:#e2e8f0}
a{color:#a5b4fc}

/* ── Header ── */
header{background:#1a1d27;border-bottom:1px solid #2d3148;padding:18px 28px;position:sticky;top:0;z-index:100}
header h1{font-size:17px;font-weight:600;color:#fff;margin-bottom:8px}
.meta{font-size:12px;color:#64748b;margin-bottom:10px}
.stats{display:flex;gap:20px;font-size:13px;color:#94a3b8;margin-bottom:10px}
.stats strong{color:#f472b6}
.controls{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.controls label{font-size:13px;color:#94a3b8}
select,input[type=text]{background:#252836;border:1px solid #3d4166;color:#e2e8f0;padding:5px 10px;border-radius:6px;font-size:13px;outline:none}
select:focus,input:focus{border-color:#6366f1}
select{min-width:220px}
input[type=text]{min-width:180px}
button{background:#6366f1;color:#fff;border:none;border-radius:6px;padding:5px 14px;font-size:13px;cursor:pointer}
button:hover{background:#4f46e5}
#count{font-size:13px;color:#64748b;margin-left:4px}

/* ── Summary panel ── */
.panel{background:#1a1d27;border:1px solid #2d3148;border-radius:10px;margin:18px 28px;padding:16px 18px}
.panel h2{font-size:13px;font-weight:600;color:#a5b4fc;margin-bottom:12px;display:flex;align-items:center;gap:8px}
.tog{font-size:12px!important;background:#252836!important;border:1px solid #3d4166!important;color:#94a3b8!important;border-radius:5px!important;padding:2px 8px!important;margin-left:auto}
table{width:100%;border-collapse:collapse;font-size:13px}
th{color:#64748b;font-weight:500;text-align:left;padding:4px 8px;border-bottom:1px solid #2d3148}
th.num,td.num{text-align:right}
td{padding:5px 8px;border-bottom:1px solid #1e2235;cursor:pointer}
tr[data-cat]:hover td{background:#252836}
tr.active td{background:#1e2235}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.bar-cell{background:#1e2235;border-radius:3px;height:10px;overflow:hidden;width:100%;min-width:80px}
.bar-fill{height:100%;border-radius:3px}
.pct{color:#64748b;font-size:12px}

/* ── Cards ── */
main{padding:0 28px 28px}
.card{background:#1a1d27;border:1px solid #2d3148;border-radius:10px;margin-bottom:18px;overflow:hidden}
.card-hd{padding:9px 14px;background:#1e2235;border-bottom:1px solid #2d3148;display:flex;gap:7px;align-items:baseline;flex-wrap:wrap}
.file-tag{font-size:11px;background:#312e81;color:#a5b4fc;padding:2px 7px;border-radius:4px;white-space:nowrap}
.cat-badge{font-size:11px;padding:2px 7px;border-radius:4px;white-space:nowrap;font-weight:500}
.test-title{font-size:13px;color:#cbd5e1}
.imgs{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:#2d3148}
.imgs:has(.col:only-child){grid-template-columns:repeat(2,1fr)}
.col{background:#0f1117;padding:9px}
.lbl{font-size:11px;font-weight:600;margin-bottom:5px;text-transform:uppercase;letter-spacing:.05em}
.lbl.exp{color:#34d399}.lbl.act{color:#f87171}.lbl.diff{color:#fbbf24}
.col img{width:100%;height:auto;display:block;border-radius:4px;cursor:zoom-in;min-height:40px;background:#1a1d27}

.hidden{display:none!important}

/* ── Lightbox ── */
#lb{display:none;position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:999;align-items:center;justify-content:center}
#lb.open{display:flex}
#lb img{max-width:92vw;max-height:92vh;border-radius:8px;box-shadow:0 0 60px #000}
#lb-close{position:absolute;top:18px;right:24px;font-size:26px;color:#fff;cursor:pointer;line-height:1;user-select:none}
</style>
</head>
<body>

<header>
  <h1>${TITLE}</h1>
  <div class="meta">Generated ${generated}</div>
  <div class="stats">
    <span>Spec files <strong>${totalFiles}</strong></span>
    <span>Unique failures <strong>${tests.length}</strong></span>
  </div>
  <div class="controls">
    <label>File</label>
    <select id="fSel"><option value="">All files</option>${fileOptions}</select>
    <label>Category</label>
    <select id="cSel"><option value="">All categories</option>${catOptions}</select>
    <label>Search</label>
    <input type="text" id="q" placeholder="keyword...">
    <button onclick="reset()">Reset</button>
    <span id="count"></span>
  </div>
</header>

<div class="panel">
  <h2>
    Category Breakdown — ${tests.length} unique failures
    <button class="tog" onclick="tog(this)">Collapse</button>
  </h2>
  <div id="sum">
    <table>
      <thead><tr><th>Category</th><th class="num">Cases</th><th class="num">Share</th><th style="min-width:90px">Distribution</th></tr></thead>
      <tbody>${summaryRows}</tbody>
    </table>
  </div>
</div>

<main id="main">${cards}</main>

<div id="lb"><span id="lb-close" onclick="closeLB()">✕</span><img id="lb-img" src="" alt=""></div>

<script>
const cards = [...document.querySelectorAll('.card')];

// Lazy load images via IntersectionObserver
const io = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    const img = e.target;
    if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
    io.unobserve(img);
  });
}, { rootMargin: '200px' });
document.querySelectorAll('img.lazy').forEach(img => io.observe(img));

function applyFilters() {
  const f = document.getElementById('fSel').value;
  const c = document.getElementById('cSel').value;
  const q = document.getElementById('q').value.toLowerCase();
  let n = 0;
  for (const card of cards) {
    const show = (!f || card.dataset.file === f)
              && (!c || card.dataset.cat  === c)
              && (!q || card.textContent.toLowerCase().includes(q));
    card.classList.toggle('hidden', !show);
    if (show) n++;
  }
  document.getElementById('count').textContent = n + ' shown';
  document.querySelectorAll('tr[data-cat]').forEach(r =>
    r.classList.toggle('active', r.dataset.cat === c));
}

function reset() {
  document.getElementById('fSel').value = '';
  document.getElementById('cSel').value = '';
  document.getElementById('q').value = '';
  applyFilters();
}

function filterByCat(row) {
  const sel = document.getElementById('cSel');
  sel.value = sel.value === row.dataset.cat ? '' : row.dataset.cat;
  applyFilters();
}

function tog(btn) {
  const d = document.getElementById('sum');
  const hide = d.style.display !== 'none';
  d.style.display = hide ? 'none' : '';
  btn.textContent = hide ? 'Expand' : 'Collapse';
}

document.getElementById('fSel').addEventListener('change', applyFilters);
document.getElementById('cSel').addEventListener('change', applyFilters);
document.getElementById('q').addEventListener('input', applyFilters);

document.querySelectorAll('.col img').forEach(img => {
  img.addEventListener('click', () => {
    const src = img.src || img.dataset.src;
    if (!src) return;
    document.getElementById('lb-img').src = src;
    document.getElementById('lb').classList.add('open');
  });
});

function closeLB() { document.getElementById('lb').classList.remove('open'); }
document.getElementById('lb').addEventListener('click', e => { if (e.target === e.currentTarget) closeLB(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLB(); });

applyFilters();
</script>
</body>
</html>`;
}

// ── Main ──────────────────────────────────────────────────────────────────────
console.log('Report dir:', REPORT_DIR);
const report  = loadReport();
const tests   = collectTests(report);
console.log(`Collected ${tests.length} unique failed test cases.`);
const encoded = encodeImages(tests);
console.log(`After image check: ${encoded.length} tests.`);
const catMap  = buildCatMap(encoded);
const html    = generateHTML(encoded, catMap);

fs.mkdirSync(DIST_DIR, { recursive: true });
fs.writeFileSync(OUTPUT, html, 'utf8');
const sizeMB = (fs.statSync(OUTPUT).size / 1024 / 1024).toFixed(1);
console.log(`\nOutput: ${OUTPUT} (${sizeMB} MB)`);
console.log(`Unique failures: ${encoded.length}  Spec files: ${[...new Set(encoded.map(t => t.file))].length}`);
console.log('\nCategory breakdown:');
CATEGORIES
  .filter(c => catMap[c.id].count > 0)
  .sort((a, b) => catMap[b.id].count - catMap[a.id].count)
  .forEach(c => console.log('  ' + String(catMap[c.id].count).padStart(3) + '  ' + c.label));
