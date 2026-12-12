# App Store assets

`screenshots/iphone-6.9/` — 1320 × 2868 (iPhone 6.9" display, portrait)
`screenshots/ipad-13/` — 2064 × 2752 (iPad 13" display, portrait)

Order: Explore, Set lists, Service order, Practice, Studio, Team.
They show the app's own look (`?app=ios`: tab bar, large titles, iPad sidebar),
with a plain 9:41 status bar drawn in.
The content is a made-up team ("Grace Chapel Worship") singing public-domain hymns.

## Regenerate

The app runs against a fake backend inside the browser (`tools/mock.cjs`),
so nothing touches the live database.

    cd web && npm run build && npx vite preview --port 4173 &
    cd store-assets/tools && node capture.cjs        # or: node capture.cjs iphone

Shots land in `tools/out/`; copy the ones you want into `screenshots/`.
