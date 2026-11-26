# rustamasadli.az

Personal site and blog of Rüstəm Əsədli, with its own SEO admin panel. Runs as one Cloudflare Worker.

- `src/index.js`: router (public pages, sitemap, robots, llms.txt, redirects, 404 log, form API, admin)
- `src/render.js`: server-side page rendering, JSON-LD, meta tags
- `src/adminapi.js`: admin API (content, revisions, media, redirects, 404s, settings, submissions)
- `src/admin/`: admin panel UI source. After editing, run `npm run build:admin` to regenerate `src/adminui.js`.
- `public/`: static files (CSS, images, logos) and `seed.json` (first-run content import into D1)

Bindings: `DB` (D1), `ASSETS` (static assets), optional `MEDIA` (R2). Secret: `ADMIN_PASSWORD`.

Admin panel: `/admin`.

Local test: `node test/dev-server.mjs` (Node 22+, uses node:sqlite in place of D1).
