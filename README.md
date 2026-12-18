# DesginSeek

Self-hosted design inspiration board. Clip images from webpages or upload local files into a personal library, organize them with nested collections and tags, and retrieve them by keyword, tag, dominant color (perceptual matching), import time, file type or size band — in a clean light UI with a magenta accent.

## Quick Start

Requires Node 22.

```bash
npm install
npm run db:migrate
npm run build
npm start        # serves on http://localhost:3000, set PORT to override
```

- `DATA_DIR` (default `./data`) holds the SQLite database and all uploaded assets.
- For a background service, run `npm start` under pm2 / launchd / systemd — any process manager works.

## Backup

Stop the service, copy the `data/` directory, restore by copying it back.

## Notes

- Designed for single-user private deployment; do not expose it directly to the public internet.
- Assets are deduplicated by SHA-256; single-file limit is 50 MB; supported formats: png / jpeg / webp / gif / avif / svg.
- Detailed usage manual (Chinese): [docs/user-manual.zh.md](docs/user-manual.zh.md).
