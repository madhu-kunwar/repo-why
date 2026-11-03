#!/usr/bin/env node
// Renders report.json into a self-contained report.html next to it.
// Usage: node render.mjs <path/to/report.json> [out.html]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const input = process.argv[2];
if (!input) { console.error("usage: node render.mjs <report.json> [out.html]"); process.exit(1); }

const report = JSON.parse(fs.readFileSync(input, "utf8"));
const out = process.argv[3] || path.join(path.dirname(input), "report.html");
const template = fs.readFileSync(path.join(here, "../assets/template.html"), "utf8");

// Escape "<" so report text can never close the <script> tag.
const data = JSON.stringify(report).replace(/[<\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
fs.writeFileSync(out, template.replace("/*__REPORT__*/null", () => data));
console.log(out);
