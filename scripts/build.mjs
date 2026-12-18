// Builds the static site from data/projects.json into dist/.
// No dependencies: run with `node scripts/build.mjs`.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const data = JSON.parse(readFileSync(join(root, 'data/projects.json'), 'utf8'));
const { site, categories, projects } = data;

// ---------- helpers ----------
const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

// Small seeded random generator so each project's chart is stable between builds.
function rng(seedText) {
  let h = 2166136261;
  for (const c of seedText) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One closed, wobbly ring around (cx, cy). Shared waves keep rings roughly parallel, like depth contours.
function ring(cx, cy, r, stretch, waves, jitter, rand) {
  const pts = [];
  const n = 72;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    let k = 1;
    for (const w of waves) k += w.amp * Math.sin(w.freq * a + w.phase);
    k += (rand() - 0.5) * jitter;
    pts.push([cx + Math.cos(a) * r * k * stretch, cy + Math.sin(a) * r * k]);
  }
  // Catmull-Rom to cubic Bezier for a smooth line.
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + 'Z';
}

// Depth chart: land in the middle, shallow banks around it, contour lines further out, a few soundings.
const varColors = { ink: 'var(--ink)', contour: 'var(--contour)', mid: 'var(--mid)', shoal: 'var(--shoal)', shoal2: 'var(--shoal-2)', land: 'var(--land)' };
const hexColors = { ink: '#10293A', contour: '#8DB4B8', mid: '#DCEFEC', shoal: '#BFE3DD', shoal2: '#A3D6CE', land: '#E9DBA8' };

function chart({ seed, w, h, cx, cy, size, stretch, rings, className = '', colors = varColors }) {
  const rand = rng(seed);
  const waves = [2, 3, 5].map((freq) => ({ freq, amp: 0.05 + rand() * 0.09, phase: rand() * Math.PI * 2 }));
  let paths = '';
  for (let i = rings; i >= 1; i--) {
    const r = (size * i) / rings;
    const fill = i === 1 ? colors.land : i === 2 ? colors.shoal2 : i === 3 ? colors.shoal : i === 4 ? colors.mid : 'none';
    const stroke = i === 1 ? colors.ink : colors.contour;
    const sw = i === 1 ? 1.4 : 1;
    paths += `<path class="contour" d="${ring(cx, cy, r, stretch, waves, 0.015, rand)}" style="--i:${rings - i};fill:${fill};stroke:${stroke};stroke-width:${sw}"/>`;
  }
  let soundings = '';
  for (let s = 0; s < 7; s++) {
    const x = (0.06 + rand() * 0.88) * w;
    const y = (0.1 + rand() * 0.8) * h;
    const dx = (x - cx) / stretch, dy = y - cy;
    if (Math.hypot(dx, dy) < size * 0.55) continue; // keep numbers off the land
    const depth = Math.round((Math.hypot(dx, dy) / size) * 9 + rand() * 4); // deeper further from land
    soundings += `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}">${depth}</text>`;
  }
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${paths}<g class="soundings">${soundings}</g></svg>`;
}

// Standalone cover files carry their own colors so they work as <img>.
const coverBg = '<rect width="100%" height="100%" fill="#F7FAF9"/>';
function coverSvg(slug) {
  const rand = rng(slug + '-pos');
  const svg = chart({
    seed: slug, w: 640, h: 400,
    cx: 200 + rand() * 240, cy: 150 + rand() * 100,
    size: 150 + rand() * 50, stretch: 1.1 + rand() * 0.9, rings: 7, colors: hexColors,
  });
  return svg
    .replace('aria-hidden="true" focusable="false">', `>${coverBg}`)
    .replace('<g class="soundings">', '<g font-family="Georgia, serif" font-style="italic" font-size="15" fill="#5C7380">');
}

// Grand Bahama from real coastline data (Natural Earth 1:10m), drawn as a depth chart.
// The shallow bands are the coastline stroked at growing widths, so they follow the real shore.
function grandBahamaMap() {
  const gb = JSON.parse(readFileSync(join(root, 'data/grand-bahama.json'), 'utf8'));
  const lat0 = 26.65 * Math.PI / 180;
  const all = gb.rings.flat();
  const minLon = Math.min(...all.map((p) => p[0])), maxLat = Math.max(...all.map((p) => p[1]));
  const maxLon = Math.max(...all.map((p) => p[0])), minLat = Math.min(...all.map((p) => p[1]));
  const S = 1000 / ((maxLon - minLon) * Math.cos(lat0));
  const pad = 130;
  const X = (lon) => pad + (lon - minLon) * Math.cos(lat0) * S;
  const Y = (lat) => pad + (maxLat - lat) * S;
  const w = Math.round(X(maxLon) + pad), h = Math.round(Y(minLat) + pad);
  let length = 0;
  const d = gb.rings.map((r) => r.map((p, i) => {
    if (i) length += Math.hypot(X(p[0]) - X(r[i - 1][0]), Y(p[1]) - Y(r[i - 1][1]));
    return `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`;
  }).join('') + 'Z').join('');
  // Outer to inner: [band width, band fill]. A thin line marks the edge of each band.
  const bands = [[220, 'var(--paper)'], [160, 'var(--paper)'], [110, 'var(--mid)'], [66, 'var(--shoal)'], [30, 'var(--shoal-2)']];
  const layers = bands.map(([bw, fill], i) =>
    `<g class="band" style="--i:${i}"><use href="#gb" style="fill:${fill};stroke:var(--contour);stroke-width:${bw + 2}"/><use href="#gb" style="fill:${fill};stroke:${fill};stroke-width:${bw}"/></g>`
  ).join('');
  // Soundings: a few depths north and south of the island, deeper further out.
  const marks = [[-78.85, 1, 34], [-78.55, -1, 72], [-78.3, 1, 96], [-78.1, -1, 50], [-78.75, -1, 100], [-78.4, 1, 46]];
  const soundings = marks.map(([lon, side, off]) => {
    const near = all.filter((p) => Math.abs(p[0] - lon) < 0.04).map((p) => Y(p[1]));
    const edge = side > 0 ? Math.min(...near) : Math.max(...near);
    const y = edge - side * off;
    return `<text x="${X(lon).toFixed(0)}" y="${y.toFixed(0)}">${Math.round(off / 9)}</text>`;
  }).join('');
  return `<svg class="hero-chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><defs><path id="gb" d="${d}" stroke-linejoin="round"/></defs>${layers}<g class="soundings">${soundings}</g><use class="land" href="#gb" style="fill:var(--land);stroke:var(--ink);stroke-width:1.6;--len:${Math.ceil(length)}"/></svg>`;
}

// ---------- page parts ----------
function layout({ title, description, rel, body, canonical }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta name="theme-color" content="#10293A">
<link rel="icon" href="${rel}favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@1,6..72,500&family=Public+Sans:wght@400;600&display=swap">
<link rel="stylesheet" href="${rel}styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap bar">
    <a class="home" href="${rel}">${esc(site.name)}</a>
    <nav aria-label="Main">
      <ul>
        <li><a href="${rel}#projects">Projects</a></li>
        <li><a href="${rel}#about">About</a></li>
        <li><a href="${rel}#contact">Contact</a></li>
      </ul>
    </nav>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p>${esc(site.name)}, ${esc(site.location)}. Built ${new Date().getFullYear()}.</p>
  </div>
</footer>
</body>
</html>
`;
}

const stackList = (items, cls = 'stack') =>
  `<ul class="${cls}">${items.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`;

function coverImg(p, rel, eager = false) {
  const src = p.screenshot ? rel + p.screenshot : `${rel}covers/${p.slug}.svg`;
  const alt = p.screenshot ? p.screenshotAlt || `Screenshot of ${p.name}` : '';
  return `<img src="${esc(src)}" alt="${esc(alt)}" width="640" height="400" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

function card(p) {
  const shown = p.stack.slice(0, 4);
  const more = p.stack.length - shown.length;
  return `<li class="card">
  <div class="card-cover">${coverImg(p, '')}</div>
  <div class="card-body">
    <h4><a href="projects/${p.slug}/">${esc(p.name)}</a></h4>
    <p>${esc(p.summary)}</p>
    ${stackList(more > 0 ? [...shown, `+${more} more`] : shown)}
  </div>
</li>`;
}

function contactLinks() {
  const c = site.contact;
  const links = [];
  if (c.email) links.push(`<li><a href="mailto:${esc(c.email)}"><span class="label">Email</span> ${esc(c.email)}</a></li>`);
  if (c.github) links.push(`<li><a href="${esc(c.github)}"><span class="label">GitHub</span> ${esc(c.github.replace(/^https?:\/\//, ''))}</a></li>`);
  if (c.linkedin) links.push(`<li><a href="${esc(c.linkedin)}"><span class="label">LinkedIn</span> ${esc(c.linkedin.replace(/^https?:\/\/(www\.)?/, ''))}</a></li>`);
  return `<ul class="contact-list">${links.join('')}</ul>`;
}

// ---------- home ----------
function home() {
  const hero = `<section class="hero" aria-labelledby="hero-title">
  <div class="wrap hero-grid">
    <div class="hero-text">
      <h1 id="hero-title">${esc(site.name)}</h1>
      <p class="role">${esc(site.title)}, ${esc(site.location)}</p>
      <p class="tagline">${esc(site.tagline)}</p>
      <p class="actions">
        <a class="button primary" href="#projects">View projects</a>
        <a class="button" href="#contact">Get in touch</a>
      </p>
    </div>
    <figure class="hero-map">
      ${grandBahamaMap()}
      <figcaption>Grand Bahama, 26°32′N 78°42′W</figcaption>
    </figure>
  </div>
</section>`;

  const st = site.stats;
  const stats = st && st.items && st.items.length ? `<section class="stats" aria-labelledby="stats-title">
  <div class="wrap">
    <h2 id="stats-title">${esc(st.title)}</h2>
    <dl class="stat-list">
      ${st.items.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join('\n      ')}
    </dl>
    ${st.languages ? `<p class="stat-langs">${esc(st.languages)}</p>` : ''}
    ${st.source ? `<p class="stat-source">${esc(st.source)}</p>` : ''}
  </div>
</section>` : '';

  const about = `<section id="about" class="section about" aria-labelledby="about-title" tabindex="-1">
  <div class="wrap about-grid">
    <div class="prose">
      <h2 id="about-title">About</h2>
      ${site.bio.map((b) => `<p>${esc(b)}</p>`).join('\n      ')}
    </div>
    <div class="skills">
      <h3>Skills from my repos</h3>
      <dl>
        ${site.skills.map((s) => `<div><dt>${esc(s.group)}</dt><dd>${esc(s.items.join(', '))}</dd></div>`).join('\n        ')}
      </dl>
    </div>
  </div>
</section>`;

  const groups = categories
    .map((c) => {
      const list = projects.filter((p) => p.category === c.id);
      if (!list.length) return '';
      return `<section class="group" aria-labelledby="cat-${c.id}">
      <div class="group-head">
        <h3 id="cat-${c.id}">${esc(c.name)}</h3>
        <p>${esc(c.intro)}</p>
      </div>
      <ul class="cards">
${list.map(card).join('\n')}
      </ul>
    </section>`;
    })
    .join('\n');

  const work = `<section id="projects" class="section work" aria-labelledby="projects-title" tabindex="-1">
  <div class="wrap">
    <h2 id="projects-title">Projects</h2>
    <p class="section-lead">${projects.length} projects I worked on this year. Open any of them for the problem it solves, its features and links.</p>
    ${groups}
  </div>
</section>`;

  const contact = `<section id="contact" class="section contact" aria-labelledby="contact-title" tabindex="-1">
  <div class="wrap">
    <h2 id="contact-title">Contact</h2>
    <p class="section-lead">Have a project in mind, or want to talk about one of mine? Reach me here.</p>
    ${contactLinks()}
  </div>
</section>`;

  return layout({
    title: `${site.name}, ${site.title}`,
    description: site.tagline,
    rel: '',
    canonical: site.baseUrl + '/',
    body: [hero, stats, about, work, contact].join('\n'),
  });
}

// ---------- project page ----------
function projectPage(p, i) {
  const rel = '../../';
  const cat = categories.find((c) => c.id === p.category);
  const prev = projects[(i - 1 + projects.length) % projects.length];
  const next = projects[(i + 1) % projects.length];
  const links = [];
  if (p.live) links.push(`<a class="button primary" href="${esc(p.live)}">${esc(p.liveLabel || 'Open live demo')}</a>`);
  if (p.repo) links.push(`<a class="button" href="${esc(p.repo)}">View the code on GitHub</a>`);
  const note = p.repoNote ? `<p class="note">${esc(p.repoNote)}</p>` : '';

  const body = `<article class="project wrap" aria-labelledby="project-title">
  <p class="back"><a href="${rel}#projects">All projects</a></p>
  <header class="project-head">
    <p class="kicker">${esc(cat ? cat.name : '')}</p>
    <h1 id="project-title">${esc(p.name)}</h1>
    <p class="lead">${esc(p.summary)}</p>
    <p class="actions">${links.join(' ')}</p>
    ${note}
  </header>
  <figure class="project-cover">${coverImg(p, rel, true)}</figure>
  <div class="project-body">
    <section aria-labelledby="problem">
      <h2 id="problem">The problem</h2>
      <p>${esc(p.problem)}</p>
    </section>
    <section aria-labelledby="features">
      <h2 id="features">Key features</h2>
      <ul class="features">${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    </section>
    <section aria-labelledby="built">
      <h2 id="built">Built with</h2>
      ${stackList(p.stack)}
    </section>
  </div>
  <nav class="pager" aria-label="More projects">
    <a href="${rel}projects/${prev.slug}/"><span class="label">Previous project</span> ${esc(prev.name)}</a>
    <a href="${rel}projects/${next.slug}/"><span class="label">Next project</span> ${esc(next.name)}</a>
  </nav>
</article>`;

  return layout({
    title: `${p.name}, a project by ${site.name}`,
    description: p.summary,
    rel,
    canonical: `${site.baseUrl}/projects/${p.slug}/`,
    body,
  });
}

function notFound() {
  return layout({
    title: `Page not found, ${site.name}`,
    description: 'This page does not exist.',
    rel: new URL(site.baseUrl + '/').pathname,
    canonical: site.baseUrl + '/404.html',
    body: `<section class="section wrap prose"><h1>This page isn't here</h1><p>The link may be old or mistyped. <a href="${new URL(site.baseUrl + '/').pathname}">Go to the home page</a> to see all projects.</p></section>`,
  });
}

// ---------- checks ----------
const slugs = new Set();
const problems = [];
for (const p of projects) {
  for (const k of ['slug', 'name', 'category', 'summary', 'problem', 'features', 'stack']) {
    if (!p[k] || (Array.isArray(p[k]) && !p[k].length)) problems.push(`${p.slug || p.name}: missing "${k}"`);
  }
  if (slugs.has(p.slug)) problems.push(`duplicate slug "${p.slug}"`);
  slugs.add(p.slug);
  if (!categories.some((c) => c.id === p.category)) problems.push(`${p.slug}: unknown category "${p.category}"`);
  if (p.screenshot && !existsSync(join(root, 'public', p.screenshot))) problems.push(`${p.slug}: screenshot file public/${p.screenshot} not found`);
}
if (problems.length) {
  console.error('projects.json has problems:\n- ' + problems.join('\n- '));
  process.exit(1);
}

// ---------- write ----------
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), out, { recursive: true });
cpSync(join(root, 'src/styles.css'), join(out, 'styles.css'));
write(join(out, 'index.html'), home());
write(join(out, '404.html'), notFound());
write(join(out, '.nojekyll'), '');
projects.forEach((p, i) => {
  write(join(out, 'projects', p.slug, 'index.html'), projectPage(p, i));
  write(join(out, 'covers', `${p.slug}.svg`), coverSvg(p.slug));
});

const missing = projects.filter((p) => p.readme === 'missing').map((p) => p.name);
const weak = projects.filter((p) => p.readme === 'weak').map((p) => `${p.name}${p.readmeNote ? ` (${p.readmeNote})` : ''}`);
console.log(`Built ${projects.length} project pages into dist/.`);
if (missing.length) console.log(`README missing: ${missing.join(', ')}`);
if (weak.length) console.log(`README weak: ${weak.join('; ')}`);
if (!site.contact.email) console.log('Contact: add your email in data/projects.json to show it.');
