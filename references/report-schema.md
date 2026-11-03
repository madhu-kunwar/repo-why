# report.json schema

`render.mjs` and `to-drawio.mjs` read this file. Unknown fields are ignored; missing
optional arrays render as empty sections. Keep strings plain text (inline `code`
with backticks is fine — it is rendered as code).

```jsonc
{
  "meta": {
    "repo": "acme-shop",                       // display name
    "summary": "2–4 sentence plain-English description of what the app does and how.",
    "stack": ["Next.js 14 (App Router)", "TypeScript", "Tailwind", "shadcn/ui", "Prisma + Postgres"],
    "generatedAt": "2026-11-03"
  },

  "architecture": {
    "nodes": [
      {
        "id": "ui-pages",                      // unique, kebab-case
        "label": "App Router pages",
        "layer": "UI",                         // UI | State | API | Service | Data | Infra | External
        "description": "Server components that render each route.",
        "files": ["app/(shop)/page.tsx", "app/layout.tsx"]
      }
    ],
    "edges": [
      { "from": "ui-pages", "to": "api-routes", "label": "fetches" }
    ]
  },

  "decisions": [
    {
      "package": "zustand",
      "category": "State management",          // free text; used for the filter chips
      "role": "Holds the cart and UI toggles on the client.",
      "usedIn": ["lib/store/cart.ts:1", "components/cart-button.tsx:8"],
      "why": "Likely because the client state is small and Redux boilerplate would outweigh it.",
      "confidence": "inferred",                // evident | inferred
      "alternatives": [
        { "name": "Redux Toolkit", "tradeoff": "More structure, devtools, middleware; heavier for a cart." },
        { "name": "React Context", "tradeoff": "Built in, but every consumer re-renders on change." }
      ],
      "wouldSwitchIf": "Client state grew into many interacting slices with complex async flows."
    }
  ],

  "concepts": [
    {
      "name": "Debounce",
      "where": ["components/search.tsx:22"],
      "explanation": "Delays running a function until input stops for N ms.",
      "whyHere": "Stops the search box from calling /api/search on every keystroke.",
      "pitfall": "Recreating the debounced function each render resets the timer — memoize it."
    }
  ],

  "flows": [
    {
      "title": "User searches products",
      "steps": [
        { "text": "User types in the search box", "file": "components/search.tsx" },
        { "text": "Debounced handler calls the search API", "file": "components/search.tsx:22" },
        { "text": "Route handler queries Postgres via Prisma", "file": "app/api/search/route.ts" }
      ]
    }
  ],

  "interview": [
    {
      "q": "Why Next.js and not a plain Vite + React SPA?",
      "a": "Concise answer grounded in the repo…",
      "refs": ["app/products/[id]/page.tsx"],
      "topic": "Architecture"                  // optional grouping
    }
  ],

  "notes": [
    "Optional extra observations: unused dependencies, risks, what you'd improve."
  ]
}
```
