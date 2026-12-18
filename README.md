# DesignSeek

Self-hosted design inspiration board with visual retrieval.

## Project Structure

| Path | Purpose |
|------|---------|
| `app/` | Next.js App Router — pages (`/` media wall, `/explore` multi-site search) and REST API routes |
| `components/wall/` | Main UI — waterfall grid, sidebar, filter bar, collection & tag trees |
| `components/item/` | Item detail panel and region overlay |
| `components/explore/` | Web repo manager and aggregated search UI |
| `components/ui/` | Minimal UI primitives (button, input, dialog) |
| `lib/` | Core logic — database schema & queries (drizzle + SQLite), ingest queue (upload / URL fetch), perceptual color matching, filters, image processing |
| `drizzle/` | SQL migrations |
| `scripts/` | Integration check suite (`scripts/integration-check.mjs`) |
| `tests/` | Unit tests (vitest) |
| `docs/` | User manual (Chinese) |
| `openspec/` | Feature specs and archived change records |

## Features

- **Ingest** — drag-and-drop, clipboard paste, or URL fetch (og extraction, batch download, referer retry); SHA-256 dedup; png / jpeg / webp / gif / avif / svg, 50 MB per file
- **Retrieve** — multi-word keyword AND search, tag AND-filter, perceptual dominant-color matching, date / type / file-size bands, combined facet counts
- **Organize** — nested collections with drag-to-assign and manual ordering, global tag rename with merge
- **Search hub** — save favorite design sites once, reach every site's search results from one keyword

## Quick Start

Requires Node 22.

```bash
npm install
npm run db:migrate
npm run build
npm start        # serves on http://localhost:3000, set PORT to override
```

`DATA_DIR` (default `./data`) holds the SQLite database and all uploaded assets.

## Backup

Stop the service, copy the `data/` directory, restore by copying it back.

## Notes

- Designed for single-user private deployment; do not expose it directly to the public internet.
- For a background service, run `npm start` under pm2 / launchd / systemd.
- Detailed usage manual (Chinese): [docs/user-manual.zh.md](docs/user-manual.zh.md).
