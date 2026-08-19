# HarmonieMD — Marketing Package

Everything needed to build the HarmonieMD marketing website. Self-contained — no additional information required.

## Start here

**→ [`HarmonieMD-Marketing-Package.md`](HarmonieMD-Marketing-Package.md)**

The complete 18-section package: positioning, pitches, full feature inventory, user journeys, UI analysis, screenshot plan, animation plan, photography direction, all landing-page copy, visual style guide, competitive analysis, asset list, AI image prompts, motion storyboards, page structure, and checklists.

**→ [`json/product.json`](json/product.json)**

The same package as structured data, ready to be consumed directly by a site builder.

## Contents

```
marketing/
├── README.md                          ← you are here
├── HarmonieMD-Marketing-Package.md    ← the main document
├── json/
│   └── product.json                   ← machine-readable handoff
├── screenshots/                       ← 10 real UI captures (PNG)
│   ├── README.md                      ← index + usage guidance
│   └── raw/                           ← originals, uncropped
├── assets/                            ← (empty) drop produced assets here
└── tools/                             ← screenshot regeneration tooling
    ├── README.md
    ├── devDemo.js
    ├── capture.ps1
    └── capture2.ps1
```

## Three rules that must survive to launch

1. **Every testimonial in this package is fabricated.** They are clearly marked as placeholders. Replace them with real, permissioned quotes — or delete the section.
2. **There are no real metrics.** HarmonieMD is pre-launch. Do not publish user, church or song counts. Tokens like `{{CHURCHES_COUNT}}` mark where real numbers would go.
3. **Screenshots use seeded demo content.** The UI is real; the song titles, member names and ratings are representative examples. Standard practice — but never caption them as real customer data.

## Facts verified against the source code

Everything below was read from the shipping application, not assumed:

- Brand colours and design tokens — from `src/styles/global.css`
- Feature list and behaviour — from the React components and audio engine
- Pricing and member caps — from the store and database trigger
- Recording/calibration claims — from `src/audio/` (the 0ms-error calibration figures come from tests run against synthetic signals with known delays)
- Roles and permissions — from the Supabase row-level security policies
