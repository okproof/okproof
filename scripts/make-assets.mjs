// Regenerates the README visuals in docs/assets/:
//   social-preview.png  1280x640, rendered by okproof's own Chrome driver
//   demo.svg            an animated terminal replaying the demo's real output
//
// Run `npm run build` first, then `node scripts/make-assets.mjs`. It needs Node 22
// and a local Chrome, Chromium or Edge (set OKPROOF_CHROME if none is found). No
// network, no model, no dependencies.
//
// The terminal text is the output of `npm run demo` (see examples/demo/README.md).
// Before drawing it, the script checks that every criterion line matches the
// committed ledger in examples/demo/out/ledger-101.md, so the SVG cannot drift
// from the real demo without this script failing.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs', 'assets');
mkdirSync(outDir, { recursive: true });

// ---- the real demo output ---------------------------------------------------
const CRITERIA = [
  ['met', '101.1', 'A user can add a note and see it in the list'],
  ['met', '101.2', 'Notes over 140 characters show an error and are not saved'],
  ['met', '101.3', 'A user can delete a note'],
  ['FAILED', '101.4', 'Notes are still there after a page reload'],
  ['untested', '101.5', 'A user can export notes as a text file'],
];

const ledger = readFileSync(join(root, 'examples', 'demo', 'out', 'ledger-101.md'), 'utf8');
for (const [, id, text] of CRITERIA) {
  if (!ledger.includes(`${id} ${text}`)) throw new Error(`ledger-101.md no longer contains "${id} ${text}"; update make-assets.mjs from a fresh \`npm run demo\``);
}
if (!ledger.includes('Not proven: 3 of 5 criteria met.')) throw new Error('ledger-101.md headline changed; update make-assets.mjs');

const HEADLINE = '3 met · 1 failed · 1 untested';

// ---- demo.svg ---------------------------------------------------------------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// [kind, payload, seconds-at-which-the-row-appears]. Rows fade in one by one, then the loop restarts.
const TOTAL = 14;
const W = 960;
const PAD = 32;
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace';
const SANS = '"Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif';
const COLOR = { met: '#3fb950', FAILED: '#f85149', untested: '#d29922' };
const LABEL = { met: 'MET', FAILED: 'FAILED', untested: 'UNTESTED' };
const GLYPH = { met: '✓', FAILED: '✗', untested: '○' };
const steps = [
  ['Running the browser tests', 'node:test · JUnit reporter · okproof driver'],
  ['Verifier on 101.4', 'scripted, no model API · refuted, 1 finding confirmed by replay'],
  ['okproof ingest → okproof gate', 'ledger rebuilt from this run'],
];
const met = CRITERIA.filter(([v]) => v === 'met').length;
let y = 72;
let i = 0;
let css = '';
let body = '';
const row = (at, svg) => {
  const a = ((at / TOTAL) * 100).toFixed(2);
  const b = (((at + 0.25) / TOTAL) * 100).toFixed(2);
  css += '@keyframes k' + i + '{0%,' + a + '%{opacity:0}' + b + '%,92%{opacity:1}100%{opacity:0}}.r' + i + '{animation:k' + i + ' ' + TOTAL + 's ease-out infinite}';
  body += '<g class="r' + i + '">' + svg + '</g>';
  i++;
};
row(0.3, '<text x="' + PAD + '" y="' + y + '" class="m cmd"><tspan class="prompt">❯</tspan> npm run demo</text>');
y += 34;
steps.forEach(([title, detail], n) => {
  row(1.2 + n * 1.1, '<text x="' + PAD + '" y="' + y + '" class="m dim"><tspan class="ok">✓</tspan> ' + esc(title) + '  <tspan class="faint">' + esc(detail) + '</tspan></text>');
  y += 26;
});
y += 18;
row(4.8, '<rect x="' + PAD + '" y="' + (y - 18) + '" width="' + (W - 2 * PAD) + '" height="40" rx="8" fill="#2d2205" stroke="#d29922" stroke-opacity=".5"/>' +
  '<text x="' + (PAD + 16) + '" y="' + (y + 7) + '" class="s claim">Agent says: <tspan font-weight="700">“Done. All 5 criteria implemented.”</tspan></text>');
y += 52;
CRITERIA.forEach(([v, id, text], n) => {
  const c = COLOR[v];
  row(5.8 + n * 0.45,
    '<rect x="' + PAD + '" y="' + (y - 15) + '" width="96" height="22" rx="11" fill="' + c + '" fill-opacity=".15" stroke="' + c + '" stroke-opacity=".6"/>' +
    '<text x="' + (PAD + 48) + '" y="' + (y + 1) + '" text-anchor="middle" class="m badge" fill="' + c + '">' + GLYPH[v] + ' ' + LABEL[v] + '</text>' +
    '<text x="' + (PAD + 112) + '" y="' + (y + 1) + '" class="m id">' + id + '</text>' +
    '<text x="' + (PAD + 172) + '" y="' + (y + 1) + '" class="s text">' + esc(text) + '</text>');
  y += 32;
});
y += 10;
const barW = W - 2 * PAD;
row(8.4, '<text x="' + PAD + '" y="' + y + '" class="s dim">Criteria proven</text><text x="' + (W - PAD) + '" y="' + y + '" text-anchor="end" class="m head">' + met + ' / ' + CRITERIA.length + '</text>' +
  '<rect x="' + PAD + '" y="' + (y + 10) + '" width="' + barW + '" height="10" rx="5" fill="#21262d"/>' +
  CRITERIA.map(([v], n) => '<rect x="' + (PAD + (n * barW) / CRITERIA.length + 1) + '" y="' + (y + 10) + '" width="' + (barW / CRITERIA.length - 2) + '" height="10" rx="5" fill="' + COLOR[v] + '"/>').join(''));
y += 52;
row(9.4, '<rect x="' + PAD + '" y="' + (y - 22) + '" width="' + barW + '" height="44" rx="8" fill="#3d1214" stroke="#f85149" stroke-opacity=".6"/>' +
  '<text x="' + (PAD + 16) + '" y="' + (y + 6) + '" class="s bad">✗ NOT PROVEN · ' + HEADLINE + '</text>' +
  '<text x="' + (W - PAD - 16) + '" y="' + (y + 6) + '" text-anchor="end" class="m faint">gate exit 1 · merge blocked</text>');
y += 40;
const H = y;
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="t d">\n' +
'<title id="t">okproof demo</title>\n' +
'<desc id="d">A terminal running npm run demo. The agent says it is done, 5 of 5. okproof reports ' + HEADLINE + ': not proven, and the gate blocks the merge.</desc>\n' +
'<style>\n' +
'.m{font-family:' + MONO + ';font-size:14px}.s{font-family:' + SANS + ';font-size:15px}\n' +
'.cmd{fill:#e6edf3;font-weight:600}.prompt{fill:#3fb950}.dim{fill:#8b949e}.faint{fill:#6e7681}.ok{fill:#3fb950}\n' +
'.claim{fill:#e3b341}.head{fill:#f0f6fc;font-weight:700}.badge{font-size:11.5px;font-weight:700;letter-spacing:.5px}\n' +
'.id{fill:#8b949e}.text{fill:#e6edf3}.bad{fill:#ff7b72;font-weight:700}\n' +
css + '\n@media (prefers-reduced-motion:reduce){g{animation:none!important;opacity:1!important}}\n' +
'</style>\n' +
'<rect width="' + W + '" height="' + H + '" rx="12" fill="#0d1117" stroke="#30363d"/>\n' +
'<path d="M0 12a12 12 0 0 1 12-12h' + (W - 24) + 'a12 12 0 0 1 12 12v24H0z" fill="#161b22"/>\n' +
'<circle cx="24" cy="18" r="6" fill="#ff5f56"/><circle cx="44" cy="18" r="6" fill="#ffbd2e"/><circle cx="64" cy="18" r="6" fill="#27c93f"/>\n' +
'<text x="' + W / 2 + '" y="23" text-anchor="middle" class="s faint" style="font-size:12px">okproof · real demo output, no model API</text>\n' +
body + '\n</svg>\n';
writeFileSync(join(outDir, 'demo.svg'), svg);
console.log('wrote docs/assets/demo.svg', `${(svg.length / 1024).toFixed(1)} KB`);

// ---- social-preview.png (rendered with okproof's own driver) ---------------------
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1280px;height:640px;background:#0d1117;color:#f0f6fc;font-family:"Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 96px;position:relative;overflow:hidden}
body:before{content:"";position:absolute;inset:0;background:radial-gradient(900px 400px at 85% 10%,#1f6feb33,transparent 70%)}
.brand{font:700 40px ui-monospace,Consolas,monospace;color:#3fb950;letter-spacing:-1px;margin-bottom:28px;position:relative}
h1{font-size:68px;line-height:1.1;font-weight:800;letter-spacing:-1.5px;max-width:1040px;position:relative}
h1 span{color:#3fb950}
.sub{margin-top:26px;font-size:28px;color:#8b949e;position:relative}
.pill{margin-top:44px;display:inline-flex;gap:0;font:600 30px ui-monospace,Consolas,monospace;position:relative;border:1px solid #30363d;border-radius:14px;background:#161b22;padding:18px 28px;align-self:flex-start}
.pill b{font-weight:600}.g{color:#3fb950}.r{color:#f85149}.y{color:#d29922}.d{color:#6e7681;padding:0 16px}
</style><body>
<div class="brand">okproof</div>
<h1>Your agent says it's done.<br><span>okproof proves it.</span></h1>
<div class="sub">Acceptance criteria in, evidence out. Zero runtime dependencies.</div>
<div class="pill"><b class="g">3 met</b><span class="d">·</span><b class="r">1 failed</b><span class="d">·</span><b class="y">1 untested</b></div>
</body>`;
const tmp = mkdtempSync(join(tmpdir(), 'okproof-assets-'));
const htmlPath = join(tmp, 'social.html');
writeFileSync(htmlPath, html);
const { Browser } = await import(pathToFileURL(join(root, 'dist', 'src', 'driver', 'index.js')).href);
const browser = await Browser.launch();
try {
  const page = await browser.newPage();
  await page.setViewport(1280, 640);
  await page.goto(pathToFileURL(htmlPath).href);
  const png = await page.screenshot();
  writeFileSync(join(outDir, 'social-preview.png'), png);
  console.log('wrote docs/assets/social-preview.png', `${(png.length / 1024).toFixed(1)} KB`);
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
