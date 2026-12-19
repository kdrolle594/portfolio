# Portfolio

My portfolio: the projects I built in 2026 by directing AI coding agents, with what each one does, its tech stack and links.

Live site: https://kdrolle594.github.io/portfolio/

## How it works

- All content lives in one file: [`data/projects.json`](data/projects.json).
- `scripts/build.mjs` turns that file into plain HTML pages in `dist/`. It has no dependencies and the pages ship with no JavaScript.
- `site.baseUrl` must match where the site lives (now `https://kdrolle594.github.io/portfolio`). Pages use relative links, so only the 404 page and canonical links depend on it.
- Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which builds the site and publishes it to GitHub Pages.

## Run it locally

Needs Node.js 20 or newer.

```bash
node scripts/build.mjs
python3 -m http.server -d dist 8000   # then open http://localhost:8000
```

## Add a project

Add an object to the `projects` list in `data/projects.json`:

```json
{
  "slug": "my-new-app",
  "name": "My New App",
  "category": "business",
  "summary": "One line on what it is.",
  "problem": "Two or three sentences on what it does (shown under \"What it does\"). Describe only what the project actually does.",
  "features": ["First feature", "Second feature"],
  "stack": ["Vue 3", "Supabase"],
  "repo": "https://github.com/kdrolle594/my-new-app",
  "live": "https://example.com",
  "screenshot": null,
  "screenshotAlt": "",
  "readme": "good"
}
```

- `category` must match an `id` in `categories` (`business`, `farming`, `devices`, `games`), or add a new category there.
- `live`, `repo` and `screenshot` can be `null`. Use `liveLabel` to change the demo button text and `repoNote` to explain a private repo.
- To use a real screenshot, put the image in `public/images/` (a 1280 × 800 WebP or JPEG works well) and set `"screenshot": "images/my-new-app.webp"` with a short `screenshotAlt` describing it. Without one, the site draws a chart-style cover for the project.
- `readme` is for your own tracking (`good`, `weak` or `missing`). The build prints the projects that still need README work.

The build stops with a clear message if a project is missing a required field, uses an unknown category, or points to a screenshot file that isn't there.

## Contact details

Set `site.contact.email` and `site.contact.github` in `data/projects.json`. To add another link later, such as LinkedIn, add a `linkedin` URL there. Empty or missing values are left off the page.

## 2026 in numbers

The strip under the header comes from `site.stats` in `data/projects.json`. Each item is a `value` and a `label`. Update the numbers there, or delete `stats` to hide the strip.

## Look

- Palette: Dark Teal `#023C40` for text, Light Cyan `#E1FAF9` for the page, Brick Ember `#C20114` only for links, buttons and small accents, and Dusty Mauve `#827081` for lines. Small muted text uses a darker mauve, `#6E5D6D`, so it passes WCAG AA.
- The hero map of Grand Bahama comes from the [Simplemaps](https://simplemaps.com) Bahamas map (free for commercial use). The West Grand Bahama, City of Freeport and East Grand Bahama districts were merged into one outline and simplified into `data/grand-bahama.json`.
