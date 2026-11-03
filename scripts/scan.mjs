#!/usr/bin/env node
// Deterministic repo scan for the repo-why skill. No dependencies, Node 18+.
// Usage: node scan.mjs <repo-path>  → JSON on stdout
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] || ".");
const catalog = JSON.parse(fs.readFileSync(path.join(here, "../references/catalog.json"), "utf8"));
const conceptDefs = JSON.parse(fs.readFileSync(path.join(here, "../references/concepts.json"), "utf8")).concepts;

const IGNORE_DIRS = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", ".turbo", ".vercel", ".output",
  "dist", "build", "out", "coverage", ".cache", ".parcel-cache", "vendor", "__pycache__",
  ".venv", "venv", "env", ".repo-why", ".ua", ".understand-anything", "target", ".idea", ".vscode",
]);
const CODE_EXT = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro", ".py"]);
const CONFIG_RE = /^(tsconfig.*\.json|jsconfig\.json|next\.config\.\w+|vite\.config\.\w+|nuxt\.config\.\w+|svelte\.config\.\w+|astro\.config\.\w+|tailwind\.config\.\w+|postcss\.config\.\w+|components\.json|eslint\.config\.\w+|\.eslintrc.*|\.prettierrc.*|biome\.json|turbo\.json|nx\.json|pnpm-workspace\.yaml|docker-compose\.ya?ml|Dockerfile|vercel\.json|netlify\.toml|\.env\.example|schema\.prisma|drizzle\.config\.\w+|jest\.config\.\w+|vitest\.config\.\w+|playwright\.config\.\w+|middleware\.(t|j)s)$/;
const ENTRY_RE = /^(src\/)?(main|index|app|server)\.(t|j)sx?$|^(src\/)?app\/(layout|page)\.(t|j)sx?$|^(src\/)?pages\/_app\.(t|j)sx?$|^(manage|main|app|wsgi|asgi)\.py$/;
const MAX_FILE_BYTES = 400_000;
const MAX_USED_IN = 15;
const MAX_HITS = 8;

// ---- walk -----------------------------------------------------------------
const files = [];
const configs = [];
const dirCounts = {};
(function walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    const rel = path.relative(root, abs).split(path.sep).join("/");
    if (e.isDirectory()) {
      if (!IGNORE_DIRS.has(e.name)) walk(abs);
      continue;
    }
    if (!e.isFile()) continue;
    if (CONFIG_RE.test(e.name)) configs.push(rel);
    const top = rel.includes("/") ? rel.split("/")[0] + "/" : "(root)";
    dirCounts[top] = (dirCounts[top] || 0) + 1;
    if (CODE_EXT.has(path.extname(e.name))) files.push(rel);
  }
})(root);

// ---- manifests ------------------------------------------------------------
const manifests = [];
const declared = new Map(); // name -> { version, dev, manifest, ecosystem }
function declare(name, version, dev, manifest, ecosystem) {
  if (!declared.has(name)) declared.set(name, { version, dev, manifest, ecosystem });
}
function findManifests(dir, depth = 0) {
  if (depth > 4) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    const rel = path.relative(root, abs).split(path.sep).join("/") || e.name;
    if (e.isDirectory()) {
      if (!IGNORE_DIRS.has(e.name)) findManifests(abs, depth + 1);
    } else if (e.name === "package.json") {
      try {
        const pkg = JSON.parse(fs.readFileSync(abs, "utf8"));
        manifests.push({
          path: rel, ecosystem: "npm", name: pkg.name, private: pkg.private,
          workspaces: pkg.workspaces, scripts: pkg.scripts || {},
          engines: pkg.engines, packageManager: pkg.packageManager,
        });
        for (const [n, v] of Object.entries(pkg.dependencies || {})) declare(n, v, false, rel, "npm");
        for (const [n, v] of Object.entries(pkg.peerDependencies || {})) declare(n, v, false, rel, "npm");
        for (const [n, v] of Object.entries(pkg.devDependencies || {})) declare(n, v, true, rel, "npm");
      } catch { /* malformed package.json */ }
    } else if (e.name === "requirements.txt") {
      manifests.push({ path: rel, ecosystem: "pip" });
      for (const line of fs.readFileSync(abs, "utf8").split("\n")) {
        const m = line.trim().match(/^([A-Za-z0-9_.\-]+)\s*([<>=!~].*)?$/);
        if (m && !line.trim().startsWith("#")) declare(m[1].toLowerCase(), m[2] || "*", false, rel, "pip");
      }
    } else if (e.name === "pyproject.toml") {
      manifests.push({ path: rel, ecosystem: "pip" });
      const txt = fs.readFileSync(abs, "utf8");
      const block = txt.match(/dependencies\s*=\s*\[([\s\S]*?)\]/);
      if (block) for (const m of block[1].matchAll(/["']([A-Za-z0-9_.\-]+)([^"']*)["']/g)) declare(m[1].toLowerCase(), m[2] || "*", false, rel, "pip");
      const poetry = txt.match(/\[tool\.poetry\.dependencies\]([\s\S]*?)(\n\[|$)/);
      if (poetry) for (const m of poetry[1].matchAll(/^([A-Za-z0-9_.\-]+)\s*=/gm)) if (m[1] !== "python") declare(m[1].toLowerCase(), "*", false, rel, "pip");
    }
  }
}
findManifests(root);

// ---- imports + concepts ---------------------------------------------------
const JS_IMPORT = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*|import\s+|export\s[^'"]*?from\s*)['"]([^'"\n]+)['"]/g;
const PY_IMPORT = /^\s*(?:from\s+([A-Za-z_][\w]*)[\w.]*\s+import|import\s+([A-Za-z_][\w]*))/gm;
const PY_ALIASES = { sklearn: "scikit-learn", cv2: "opencv-python", PIL: "pillow", yaml: "pyyaml", bs4: "beautifulsoup4", dotenv: "python-dotenv" };

const usage = new Map(); // pkg -> Set(files)
const compiled = conceptDefs.map((c) => ({ ...c, re: new RegExp(c.regex, (c.flags || "").replace("g", "")) }));
const conceptHits = Object.fromEntries(conceptDefs.map((c) => [c.id, { count: 0, files: new Set(), hits: [] }]));

function pkgName(spec) {
  if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("~") || spec.startsWith("@/") || spec.startsWith("#")) return null;
  if (spec.startsWith("node:")) return null;
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}
function addUse(name, file) {
  if (!usage.has(name)) usage.set(name, new Set());
  usage.get(name).add(file);
}

for (const rel of files) {
  const abs = path.join(root, rel);
  let src;
  try {
    if (fs.statSync(abs).size > MAX_FILE_BYTES) continue;
    src = fs.readFileSync(abs, "utf8");
  } catch { continue; }

  if (rel.endsWith(".py")) {
    for (const m of src.matchAll(PY_IMPORT)) {
      const mod = m[1] || m[2];
      addUse((PY_ALIASES[mod] || mod).toLowerCase(), rel);
    }
  } else {
    for (const m of src.matchAll(JS_IMPORT)) {
      const n = pkgName(m[1]);
      if (n) addUse(n, rel);
    }
  }

  const lines = src.split("\n");
  for (const c of compiled) {
    const bucket = conceptHits[c.id];
    // fast reject on whole file, then locate lines
    const whole = new RegExp(c.re.source, c.re.flags);
    if (!whole.test(src) && !whole.test(rel)) continue;
    let fileHit = false;
    lines.forEach((line, i) => {
      if (c.re.test(line)) {
        bucket.count++;
        fileHit = true;
        if (bucket.hits.length < MAX_HITS) bucket.hits.push({ at: `${rel}:${i + 1}`, snippet: line.trim().slice(0, 160) });
      }
    });
    if (!fileHit && c.re.test(rel)) { bucket.count++; fileHit = true; if (bucket.hits.length < MAX_HITS) bucket.hits.push({ at: rel, snippet: "(file name)" }); }
    if (fileHit) bucket.files.add(rel);
  }
}

// ---- assemble -------------------------------------------------------------
function lookup(name) {
  if (catalog.packages[name]) return catalog.packages[name];
  for (const [prefix, entry] of Object.entries(catalog.prefixes)) if (name.startsWith(prefix)) return { ...entry, matchedPrefix: prefix };
  return null;
}

const packages = [...declared.entries()].map(([name, d]) => {
  const used = usage.get(name) || new Set();
  const entry = lookup(name);
  return {
    name, version: d.version, dev: d.dev, ecosystem: d.ecosystem, manifest: d.manifest,
    importedByFiles: used.size, usedIn: [...used].slice(0, MAX_USED_IN),
    category: entry?.category || null,
    catalog: entry && entry.alternatives?.length ? { what: entry.what, pickWhen: entry.pickWhen, alternatives: entry.alternatives } : entry ? { what: entry.what } : null,
  };
}).sort((a, b) => (a.dev - b.dev) || (b.importedByFiles - a.importedByFiles) || a.name.localeCompare(b.name));

const unused = packages.filter((p) => p.importedByFiles === 0).map((p) => p.name);
// JS imports that no manifest declares (often path aliases or hoisted workspace deps)
const undeclaredImports = [...usage.keys()]
  .filter((n) => !declared.has(n) && !fs.existsSync(path.join(root, n)) && !fs.existsSync(path.join(root, "src", n)))
  .filter((n) => [...usage.get(n)].some((f) => !f.endsWith(".py")) && usage.get(n).size >= 2)
  .slice(0, 30);

const has = (n) => declared.has(n);
const hints = [];
if (has("next")) hints.push(fs.existsSync(path.join(root, "app")) || fs.existsSync(path.join(root, "src/app")) ? "Next.js App Router" : "Next.js (pages router or mixed)");
if ([...declared.keys()].filter((n) => n.startsWith("@radix-ui/")).length >= 2 && (has("class-variance-authority") || configs.some((c) => c.endsWith("components.json")))) hints.push("shadcn/ui (Radix + Tailwind + cva)");
if (has("vite") && has("react") && !has("next")) hints.push("Vite + React SPA");
if (has("nuxt")) hints.push("Nuxt");
if (has("@sveltejs/kit")) hints.push("SvelteKit");
if (has("astro")) hints.push("Astro");
if (has("@angular/core")) hints.push("Angular");
if (has("expo") || has("react-native")) hints.push("React Native / Expo");
if (has("electron")) hints.push("Electron desktop app");
if (has("typescript")) hints.push("TypeScript");
if (configs.some((c) => /pnpm-workspace|turbo\.json|nx\.json/.test(c)) || manifests.some((m) => m.workspaces)) hints.push("Monorepo");
for (const n of ["django", "fastapi", "flask"]) if (has(n)) hints.push(n);

const lockfiles = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock", "poetry.lock", "uv.lock"].filter((f) => fs.existsSync(path.join(root, f)));

let understandAnything = { present: false };
for (const p of [".ua/knowledge-graph.json", ".understand-anything/knowledge-graph.json"]) {
  const abs = path.join(root, p);
  if (!fs.existsSync(abs)) continue;
  understandAnything = { present: true, path: p };
  try {
    const g = JSON.parse(fs.readFileSync(abs, "utf8"));
    const nodes = g.nodes || g.graph?.nodes || [];
    const edges = g.edges || g.links || g.graph?.edges || [];
    const layers = {};
    for (const n of nodes) { const l = n.layer || n.architecturalLayer || n.type || "unknown"; layers[l] = (layers[l] || 0) + 1; }
    Object.assign(understandAnything, { nodes: nodes.length, edges: edges.length, layers, topLevelKeys: Object.keys(g) });
  } catch (err) { understandAnything.error = String(err.message || err); }
  break;
}

const concepts = compiled.map((c) => ({
  id: c.id, name: c.name, hint: c.hint,
  occurrences: conceptHits[c.id].count, files: conceptHits[c.id].files.size, hits: conceptHits[c.id].hits,
})).filter((c) => c.occurrences > 0).sort((a, b) => b.files - a.files);

const readme = ["README.md", "readme.md", "README.MD", "Readme.md"].find((f) => fs.existsSync(path.join(root, f)));
const docs = [];
for (const d of ["docs", "adr", "doc/adr", "docs/adr", "docs/decisions"]) if (fs.existsSync(path.join(root, d))) docs.push(d + "/");

process.stdout.write(JSON.stringify({
  repo: path.basename(root), root, scannedAt: new Date().toISOString(),
  totals: { codeFiles: files.length, declaredPackages: packages.length },
  stackHints: hints, lockfiles, readme: readme || null, decisionDocs: docs,
  manifests, configs: configs.sort(),
  entryPoints: files.filter((f) => ENTRY_RE.test(f)).slice(0, 20),
  topDirs: Object.entries(dirCounts).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([dir, files]) => ({ dir, files })),
  packages, unused, undeclaredImports, concepts, understandAnything,
}, null, 2) + "\n");
