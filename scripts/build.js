#!/usr/bin/env node
/**
 * Builds the repeated parts of the site from projects.json.
 *
 *   npm run build          rewrite the generated regions
 *   npm run build -- --check   fail (exit 1) if any file is out of date
 *
 * Generated regions sit between marker comments, e.g.
 *   <!-- build:nav --> ... <!-- /build:nav -->
 * Everything outside the markers is left alone, so the pages stay plain,
 * hand-editable static HTML. Line endings (LF/CRLF) of each file are kept.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const check = process.argv.includes('--check');
const { home, projects } = JSON.parse(fs.readFileSync(path.join(root, 'projects.json'), 'utf8'));

const SITE = 'https://jandu.top/';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const tiles = projects.filter((p) => p.placement === 'tile');
const archive = projects.filter((p) => p.placement === 'archive');
const ordered = [...tiles, ...archive];

for (const p of projects) {
  if (!['tile', 'archive'].includes(p.placement)) throw new Error(`${p.page}: placement must be "tile" or "archive"`);
  if (!fs.existsSync(path.join(root, p.page))) throw new Error(`${p.page}: file not found`);
}

/* ---------- region helpers ---------- */

/** Replace the body of a marked region. `open`/`close` are the full marker texts. */
function region(src, file, open, close, body) {
  const re = new RegExp(`^([ \\t]*)${escRe(open)}\\n[\\s\\S]*?^[ \\t]*${escRe(close)}$`, 'm');
  if (!re.test(src)) throw new Error(`${file}: marker ${open} … ${close} not found`);
  return src.replace(re, (_m, ind) => `${ind}${open}\n${body}\n${ind}${close}`);
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const html = (name) => [`<!-- build:${name} -->`, `<!-- /build:${name} -->`];

/* ---------- generators ---------- */

function workSection() {
  const t = tiles.map((p) => `    <a href="/${p.page}"
       class="btn btn-outline-light btn-lg rounded">
      <h1>${esc(p.title)}</h1>
      <p class="intro-text">
        ${p.tileText}
      </p>
      <span class="emoji">${p.emoji}</span>
    </a>
`).join('\n');
  const a = archive.map((p) => `        <li><a href="/${p.page}">${esc(p.title)}</a> ${p.archiveText}</li>`).join('\n');
  return `${t}
    <nav class="work-archive span-col-3" aria-labelledby="work-archive-title">
      <h2 id="work-archive-title">Archive</h2>
      <ul>
${a}
      </ul>
    </nav>`;
}

const NAV = `  <nav id="mainNav"
       class="navbar navbar-expand-lg navbar-light fixed-top">
    <div class="container">

      <div class="navbar-brand">
        <a class="text-uppercase fw-bold"
           href="#page-top"
           data-scroll-to="#page-top">
          JánDugovič
        </a>

        <span class="ps-3 fw-light small text-light d-none d-md-inline">
          Product Designer's Portfolio
        </span>
      </div>

      <a href="/">
        ← Back
      </a>
    </div>
    <!--  /.container -->
  </nav>`;

function pager(page) {
  const i = ordered.findIndex((p) => p.page === page);
  const next = ordered[(i + 1) % ordered.length];
  return `  <ul class="list-inline container text-center pt-1">
    <li class="list-inline-item">
      <a href="#" onclick="history.back(); return false;">
        ← Back Home
      </a>
    </li>
    <li class="list-inline-item">
      <a href="/${next.page}">
        → Next Project
      </a>
    </li>
  </ul>`;
}

function sitemap() {
  const url = (loc, lastmod, priority) => `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <priority>${priority}</priority>
  </url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generated from projects.json by scripts/build.js. Do not edit by hand. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[url(SITE, home.lastmod, '1.0'), ...ordered.map((p) => url(SITE + p.page, p.lastmod, p.priority))].join('\n')}
</urlset>
`;
}

function webmcpProjects() {
  const list = ordered.map((p) => ({ title: p.title, url: SITE + p.page, summary: p.summary }));
  return `  const PROJECTS = ${JSON.stringify(list, null, 2).replace(/"(\w+)":/g, "$1:").replace(/\n/g, "\n  ")};`;
}

/* ---------- apply ---------- */

const stale = [];
function update(file, fn) {
  const full = path.join(root, file);
  const raw = fs.readFileSync(full, 'utf8');
  const crlf = raw.includes('\r\n');
  const src = raw.replace(/\r\n/g, '\n');
  let out = fn(src);
  if (crlf) out = out.replace(/\n/g, '\r\n');
  if (out === raw) return;
  stale.push(file);
  if (!check) fs.writeFileSync(full, out);
}

update('index.html', (s) => region(s, 'index.html', ...html('work'), workSection()));
update('sitemap.xml', () => sitemap());
update('js/webmcp.js', (s) => region(s, 'js/webmcp.js', '// build:projects', '// /build:projects', webmcpProjects()));
for (const p of projects) {
  update(p.page, (s) => {
    s = region(s, p.page, ...html('nav'), NAV);
    return region(s, p.page, ...html('pager'), pager(p.page));
  });
}

if (check) {
  if (stale.length) {
    console.error(`✗ out of date with projects.json: ${stale.join(', ')}\n  run: npm run build`);
    process.exit(1);
  }
  console.log('✓ generated parts match projects.json');
} else {
  console.log(stale.length ? `✓ updated: ${stale.join(', ')}` : '✓ nothing to update');
}
