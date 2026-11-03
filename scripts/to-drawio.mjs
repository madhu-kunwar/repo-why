#!/usr/bin/env node
// Converts report.json into architecture.drawio (one page for the architecture,
// one page per flow). Opens in diagrams.net or the draw.io VS Code extension.
// Usage: node to-drawio.mjs <path/to/report.json> [out.drawio]
import fs from "node:fs";
import path from "node:path";

const input = process.argv[2];
if (!input) { console.error("usage: node to-drawio.mjs <report.json> [out.drawio]"); process.exit(1); }
const report = JSON.parse(fs.readFileSync(input, "utf8"));
const out = process.argv[3] || path.join(path.dirname(input), "architecture.drawio");

const LAYERS = ["UI", "State", "API", "Service", "Data", "Infra", "External"];
const COLORS = {
  UI: ["#dae8fc", "#6c8ebf"], State: ["#e1d5e7", "#9673a6"], API: ["#ffe6cc", "#d79b00"],
  Service: ["#d5e8f4", "#3a7ca5"], Data: ["#d5e8d4", "#82b366"], Infra: ["#f5f5f5", "#666666"],
  External: ["#f8cecc", "#b85450"],
};
const attr = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");
const html = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cellId = (s) => "c-" + String(s).replace(/[^A-Za-z0-9_-]/g, "_");

function page(name, id, cells) {
  return `<diagram name="${attr(name)}" id="${attr(id)}"><mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1600" pageHeight="1200" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join("")}</root></mxGraphModel></diagram>`;
}
const vertex = (id, value, style, x, y, w, h, tooltip) =>
  `<object id="${attr(id)}" label="${attr(value)}"${tooltip ? ` tooltip="${attr(tooltip)}"` : ""}><mxCell style="${style}" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell></object>`;
const edge = (id, src, tgt, label) =>
  `<mxCell id="${attr(id)}" value="${attr(label || "")}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;html=1;endArrow=block;endFill=1;fontSize=11;fontColor=#555555;strokeColor=#888888;" edge="1" parent="1" source="${attr(src)}" target="${attr(tgt)}"><mxGeometry relative="1" as="geometry"/></mxCell>`;

const pages = [];

// ---- architecture ---------------------------------------------------------
const arch = report.architecture || { nodes: [], edges: [] };
if (arch.nodes.length) {
  const used = [...new Set(arch.nodes.map((n) => n.layer || "Service"))];
  const order = [...LAYERS.filter((l) => used.includes(l)), ...used.filter((l) => !LAYERS.includes(l))];
  const W = 200, H = 60, GX = 120, GY = 40, X0 = 40, Y0 = 80;
  const cells = [];
  cells.push(vertex("title", `<b>${html(report.meta?.repo || "Repository")}</b> — architecture`, "text;html=1;fontSize=18;align=left;verticalAlign=middle;", X0, 20, 600, 30));
  order.forEach((layer, ci) => {
    const inCol = arch.nodes.filter((n) => (n.layer || "Service") === layer);
    const x = X0 + ci * (W + GX);
    const [fill, stroke] = COLORS[layer] || COLORS.Infra;
    const laneH = inCol.length * (H + GY) + 40;
    cells.push(vertex(`lane-${ci}`, layer, `rounded=1;whiteSpace=wrap;html=1;fillColor=none;dashed=1;strokeColor=${stroke};fontColor=${stroke};fontStyle=1;verticalAlign=top;align=left;spacingLeft=10;arcSize=4;`, x - 15, Y0 - 10, W + 30, laneH));
    inCol.forEach((n, ri) => {
      const files = (n.files || []).slice(0, 4).map(html).join("<br>");
      const label = `<b>${html(n.label || n.id)}</b>${files ? `<br><font style="font-size:10px" color="#555555">${files}</font>` : ""}`;
      cells.push(vertex(cellId(n.id), label, `rounded=1;whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=${stroke};fontSize=12;`, x, Y0 + 25 + ri * (H + GY), W, H, n.description));
    });
  });
  (arch.edges || []).forEach((e, i) => {
    if (arch.nodes.some((n) => n.id === e.from) && arch.nodes.some((n) => n.id === e.to)) cells.push(edge(`e${i}`, cellId(e.from), cellId(e.to), e.label));
  });
  pages.push(page("Architecture", "architecture", cells));
}

// ---- flows ----------------------------------------------------------------
(report.flows || []).forEach((f, fi) => {
  const cells = [];
  const W = 340, H = 64, GY = 40, X0 = 60, Y0 = 80;
  cells.push(vertex(`ft${fi}`, `<b>${html(f.title)}</b>`, "text;html=1;fontSize=18;align=left;verticalAlign=middle;", X0, 20, 600, 30));
  (f.steps || []).forEach((s, si) => {
    const label = `<b>${si + 1}.</b> ${html(s.text)}${s.file ? `<br><font style="font-size:10px" color="#555555">${html(s.file)}</font>` : ""}`;
    cells.push(vertex(`f${fi}s${si}`, label, "rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;align=left;spacingLeft=10;fontSize=12;", X0, Y0 + si * (H + GY), W, H));
    if (si > 0) cells.push(edge(`f${fi}e${si}`, `f${fi}s${si - 1}`, `f${fi}s${si}`));
  });
  pages.push(page(`Flow: ${f.title}`.slice(0, 60), `flow-${fi}`, cells));
});

if (!pages.length) { console.error("report.json has no architecture nodes or flows"); process.exit(1); }
fs.writeFileSync(out, `<mxfile host="repo-why" type="device">${pages.join("")}</mxfile>\n`);
console.log(out);
