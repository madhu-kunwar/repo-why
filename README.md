# repo-why

A Claude skill that explains **why** a codebase is built the way it is, so you can
understand it deeply and defend it in an interview.

Most codebase tools explain *what* the code is. repo-why explains the decisions:

- **Every important library**: its role in this repo, why it was likely chosen, the
  alternatives with honest trade-offs (shadcn/ui vs Material UI, Zustand vs Redux,
  Prisma vs Drizzle, Next.js vs Remix vs Vite…), and when you'd switch
- **The concepts the code relies on** (debounce, memoization, server components,
  middleware, webhook verification…), each tied to the exact `file:line`
- **Key flows**, traced step by step through the files
- **Interview questions with answers**, grounded in the repo

![repo-why report for shadcn-ui/taxonomy](assets/screenshot.jpg)

## Output

Everything is written to `<your-repo>/.repo-why/`:

| File | What it is |
|---|---|
| `report.html` | Interactive page: architecture graph, decision cards, concepts, flows, interview practice with hidden answers |
| `architecture.drawio` | Editable diagram: one page for the architecture, one per flow. Opens in [diagrams.net](https://app.diagrams.net) or the draw.io VS Code extension |
| `scan.json`, `report.json` | The raw data |

See [`examples/taxonomy/`](examples/taxonomy/) for a full run on
[shadcn-ui/taxonomy](https://github.com/shadcn-ui/taxonomy).

## Install

Requires [Claude Code](https://claude.com/product/claude-code) and Node 18+. No npm dependencies.

**For all your projects:**

```bash
git clone https://github.com/madhu-kunwar/repo-why.git ~/.claude/skills/repo-why
```

**For one project only** (shared with everyone who clones it):

```bash
git clone https://github.com/madhu-kunwar/repo-why.git .claude/skills/repo-why
```

**claude.ai:** download this repo as a ZIP and upload it under Settings → Capabilities → Skills.

## Use

Open any project in Claude Code and ask in plain words:

- "Explain this repo for an interview"
- "Why does this project use zustand? What else could we have used?"
- "Make a draw.io diagram of this codebase"

Or name it directly: "use the repo-why skill on this project". For a monorepo,
say which app to focus on.

Then open `.repo-why/report.html` in your browser. Add `.repo-why/` to your
`.gitignore` if you don't want the output committed.

## How it works

1. **Deterministic scan.** `scripts/scan.mjs` reads the manifests, maps every
   dependency to the files that import it, looks it up in a catalog of ~90 libraries,
   and pattern-matches the code for concepts. No AI involved, so these facts are reliable.
2. **Claude explains.** Following `SKILL.md`, Claude reads the actual code behind
   those facts and writes the decision cards, concept explanations, flows and
   interview Q&A.
3. **Render.** `render.mjs` and `to-drawio.mjs` turn the result into the HTML page
   and the draw.io file.

Each "why" is labelled **documented** (stated in the README, comments or docs) or
**inferred** (Claude's reading of the code), so you never present a guess as fact.

## Works well with Understand-Anything

If you use [Understand-Anything](https://github.com/Lum1104/Understand-Anything),
run its `/understand` first. repo-why picks up `.ua/knowledge-graph.json` and reuses
its structure graph, then adds the "why" layer on top.

## Limitations

- Tuned for JavaScript/TypeScript projects. Python is scanned, but more simply.
- Reasons are inferred unless the repo documents them. Treat them as a starting point
  and check before you repeat them in an interview.
- The diagram uses a simple column-per-layer layout. Open the `.drawio` file to
  rearrange it.

## Contributing

The easiest contribution is knowledge, not code:

- Add or improve a library in [`references/catalog.json`](references/catalog.json)
- Add a concept pattern in [`references/concepts.json`](references/concepts.json)

## Layout

```
SKILL.md                    workflow Claude follows
references/catalog.json     ~90 libraries: category, when to pick, alternatives + trade-offs
references/concepts.json    regex patterns for concepts (debounce, memo, RSC, webhooks…)
references/report-schema.md shape of report.json
scripts/scan.mjs            deterministic scan: deps, usage, concepts, configs
scripts/render.mjs          report.json → report.html
scripts/to-drawio.mjs       report.json → architecture.drawio
assets/template.html        the report page
examples/taxonomy/          sample output
```

## Credits

The example in `examples/taxonomy/` analyses
[shadcn-ui/taxonomy](https://github.com/shadcn-ui/taxonomy) (MIT License,
© 2022 shadcn). No code from that project is included.

## License

[MIT](LICENSE) © 2026 Madhu Kunwar
