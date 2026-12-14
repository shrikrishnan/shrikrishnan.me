# Shrikrishnan Balakrishnan – Personal Site

## 🌐 Live Site
- https://shrikrishnan.me

## 📄 Overview
Single-page portfolio: about, experience, skills, writing and contact. Light/dark theme follows the system setting, and the resume is a download link.

## 🛠️ Tech Stack
- Plain HTML5, CSS3, vanilla JS, no framework. Content lives in `data/profile.json` and a small Node script (no dependencies) renders it to static HTML, so everything is in the served page for search engines and AI crawlers.
- System font stacks (no external font requests).
- Assets: resume PDF, favicons, OG image in `resource/`

## ✏️ Changing content
1. Edit `data/profile.json` (name, role, experience, skills, writing topics, profile links) or the page layout in `templates/`.
2. Run `npm run build` (same as `node scripts/build.mjs`). It rewrites `index.html`, `profiles/index.html`, `play/index.html`, `sitemap.xml` (with today's date as `lastmod`), `llms.txt`, the JSON-LD, the "Last updated" time in the footer, and the cache-busting versions of `style.css`, `main.js`, `play/play.css` and `play/play.js`.
3. Commit the JSON and the generated files together. `npm run check` fails if they are out of date.

In text fields, `[label](https://example.com)` becomes a link and `{years}` becomes the whole years of experience, so the "7+ years" wording updates itself on every build. The live counter (years, months, days) is calculated in the browser from the job dates.

When the blog goes live, set `blog.live` to `true`: the header gets a Blog link and the structured data describes the blog.

## 📁 Structure
- `data/profile.json` — all page content (single source of truth)
- `templates/` — page layouts with `{{placeholders}}`
- `scripts/build.mjs` — renders the templates from the JSON
- `index.html`, `profiles/index.html`, `play/index.html`, `sitemap.xml`, `llms.txt` — generated, do not edit by hand
- `style.css` — styling (light/dark, layout)
- `main.js` — theme toggle and experience counter (shared with `profiles/` and `play/`)
- `play/play.css`, `play/play.js` — the game layer of the play page (hand-written; its HTML is generated)
- `404.html` — not-found page (served by GitHub Pages)
- `favicon.ico` — root favicon for crawlers
- `resource/` — resumes, favicons, portrait, Open Graph image (`og-image.png`, 1200x630)

## ▶️ Getting Started
```sh
git clone https://github.com/shrikrishnan/shrikrishnan.me.git
cd shrikrishnan.me
npm run build                      # regenerate the pages (Node 18+)
python -m http.server 8088         # or any static server, then open http://localhost:8088
```

## 🚀 Deployment
Static site for GitHub Pages: the generated HTML is committed, so no build runs on the server. Point `https://shrikrishnan.me` to the deployed output.

## 📝 License
MIT (if applicable). Created by Shrikrishnan Balakrishnan.