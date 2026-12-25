/* ============================================================================
   Checks for cleavestack.com. A push to main is live at once, so these run on
   the pull request.

   npm test            every page: local links and anchors resolve, everything the
                       page loads from this site exists, no WCAG 2.1 AA violation
                       in light or dark, no sideways scrolling at 390 px
   npm run external    outbound links and their anchors. Advisory in CI: other
                       sites fail for reasons outside this repo

   It lives under .github/ because GitHub Pages publishes this whole repo except
   folders that start with a dot. It serves the site itself on a free port.
   ============================================================================ */
import http from "node:http";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SITE = `https://${readFileSync(path.join(ROOT, "CNAME"), "utf8").trim()}`;
const PHONE = 390;
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const problems = [];

const pages = readdirSync(ROOT, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name.endsWith(".html"))
  .map((e) => path.relative(ROOT, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/"))
  .filter((p) => !p.startsWith(".") && !p.includes("node_modules/") && !/^google[0-9a-f]+\.html$/.test(p)) /* the last one is Search Console's proof of ownership, not a page */
  .sort();
if (!pages.length) throw new Error("no pages found");

/* ----- links ----- */
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
/* Comments and scripts hold markup that is not on the page. */
const markup = (html) => html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/g, "");
const hasAnchor = (html, id) => markup(html).includes(`id="${id}"`);
const toFile = (pathname) => {
  const rel = decodeURIComponent(pathname).replace(/^\//, "");
  const full = path.join(ROOT, rel);
  if (rel === "" || (existsSync(full) && statSync(full).isDirectory())) return path.posix.join(rel, "index.html");
  return rel;
};

const outbound = new Map();
for (const page of pages) {
  const html = markup(read(page));
  const found = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g), ...html.matchAll(/<meta\b[^>]*\bcontent="(https:\/\/[^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
  for (const link of new Set(found)) {
    if (/^(?:data|mailto|tel):/.test(link)) continue;
    const url = new URL(link, `${SITE}/${page}`);
    if (url.origin !== SITE) {
      if (!outbound.has(url.href)) outbound.set(url.href, page);
      continue;
    }
    const file = toFile(url.pathname);
    if (!existsSync(path.join(ROOT, file))) problems.push(`${page}: "${link}" points at ${file}, which does not exist`);
    else if (url.hash.length > 1 && !hasAnchor(read(file), url.hash.slice(1))) problems.push(`${page}: "${link}" points at an anchor that ${file} does not have`);
  }
}
for (const [, loc] of read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const url = new URL(loc);
  if (url.origin !== SITE || !existsSync(path.join(ROOT, toFile(url.pathname)))) problems.push(`sitemap.xml: ${loc} is not a page of this site`);
}

function finish(success) {
  if (problems.length) {
    console.error(`${problems.join("\n")}\n\n${problems.length} problem(s).`);
    process.exit(1);
  }
  console.log(success);
  process.exit(0);
}

if (process.argv.includes("--external")) {
  problems.length = 0;
  await Promise.all([...outbound].map(async ([href, page]) => {
    try {
      const res = await fetch(href, { signal: AbortSignal.timeout(20000), headers: { "user-agent": "Mozilla/5.0 (link check)" } });
      /* Medium and others refuse every script, so this says nothing about the link. */
      if (res.status === 403 || res.status === 429) console.log(`${page}: ${href} refuses scripts (${res.status}), not checked`);
      else if (!res.ok) problems.push(`${page}: ${href} answered ${res.status}`);
      else if (new URL(href).hash && !hasAnchor(await res.text(), new URL(href).hash.slice(1))) problems.push(`${page}: ${href} answered, but has no such anchor`);
    } catch (error) {
      problems.push(`${page}: ${href} failed (${error.cause?.code || error.name})`);
    }
  }));
  finish(`${outbound.size} outbound links checked, none broken.`);
}

/* ----- browser checks ----- */
const TYPES = { ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain" };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, toFile(new URL(req.url, SITE).pathname));
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const { default: puppeteer } = await import("puppeteer");
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const browser = await puppeteer.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const missing = new Set();

await Promise.all(pages.map(async (page) => {
  for (const scheme of ["light", "dark"]) {
    const tab = await browser.newPage();
    /* The palette follows the system setting; reduced motion settles the animations. */
    await tab.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: "reduce" }]);
    tab.on("response", (r) => { if (r.url().startsWith(base) && r.status() >= 400 && !r.url().endsWith("/favicon.ico")) missing.add(`${page}: loads ${r.url().slice(base.length)}, which does not exist`); });
    await tab.goto(`${base}/${page}`, { waitUntil: "load" });
    await tab.evaluate(axeSource);
    const { violations } = await tab.evaluate((tags) => document.fonts.ready.then(() => window.axe.run(document, { runOnly: { type: "tag", values: tags } })), TAGS);
    for (const v of violations) for (const n of v.nodes) problems.push(`${page} [${scheme}]: ${v.id} (${v.impact}), ${v.help}: ${n.target.join(" ")}`);
    await tab.close();
  }
  const phone = await browser.newPage();
  await phone.setViewport({ width: PHONE, height: 844, isMobile: true, hasTouch: true });
  await phone.goto(`${base}/${page}`, { waitUntil: "load" });
  const wide = await phone.evaluate(async (width) => {
    await document.fonts.ready;
    const scroll = document.documentElement.scrollWidth;
    if (scroll <= width) return null;
    const culprit = [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > width + 1 || (el.clientWidth && el.scrollWidth > width && getComputedStyle(el).overflowX === "visible"))
      .pop();
    return `${scroll}px wide${culprit ? `: <${culprit.tagName.toLowerCase()}> ${culprit.textContent.trim().slice(0, 60)}` : ""}`;
  }, PHONE);
  if (wide) problems.push(`${page}: scrolls sideways at ${PHONE}px, ${wide}`);
  await phone.close();
}));
await browser.close();
problems.push(...missing);
finish(`${pages.length} pages: links resolve, no WCAG 2.1 AA violations in light or dark, no sideways scrolling at ${PHONE}px.`);
