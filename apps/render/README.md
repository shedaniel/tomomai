# @tomomai/render

Standalone image-render service, extracted from `apps/main` to move the rendered
webp **egress off Vercel** (Fast Origin Transfer). `apps/main` does auth, mints a
short-lived signed token, and 302s the client here; this service verifies the
token, renders with `skia-canvas`, and serves the webp directly.

Output is a **byte-identical lift-and-shift** of `apps/main`'s renderer (same
skia `toBuffer`, `density=scale`, `quality 0.85`). Encode tuning (sharp / `@1x`)
is a deliberate later step.

## Routes

`GET /img?t=<token>[&profile=1]` (`profile=1` is dev-only and prints a span tree).
The token ([docs/render-token-v3.md](../../docs/render-token-v3.md)) carries the
whole image: its `game` and `route`, the player header and the scores. Catalog
fields are joined from `/api/v1/games/{game}/songs`, so no database is read.
`src/routes/dispatch.ts` picks the handler. maimai has `export-image`,
`last-credit` and `daily-plays`. CHUNITHM has `export-image` (the rating
breakdown) and `daily-plays`, drawn by `src/lib/chunithm/render-image.ts`.

`GET /health` — liveness.

## Run

```sh
cp .env.example .env.local   # set RENDER_TOKEN_SECRET (must match apps/main), CATALOG_URL, NEXT_PUBLIC_R2_URL, PUBLIC_DIR
pnpm --filter @tomomai/render dev
```

`make env` at the repo root generates `.env.local` for the local docker stack.
`pnpm --filter @tomomai/render test` runs the `node:test` suites through tsx.

This app **owns its own** `/res` assets under `public/res` — a curated ~35MB
subset (only the image dirs + 5 `FontLibrary.use()` fonts skia actually reads),
not the website's full 122MB tree. The render-composite assets have zero
browser/UI use in `apps/main`; they belonged to the renderer all along. `PUBLIC_DIR`
defaults to `process.cwd()/public`, so dev needs no config; Docker uses /app/public.

If a renderer adds a new `/res` category, drop it into `public/res` (a missing
asset 502s loudly at request time). `public/res/preloaded` is a runtime cover
cache and is gitignored.

## Deploy

```sh
docker build -f apps/render/Dockerfile -t tomomai-render .   # build from repo root
```

Run on any cheap-egress host (Fly / Railway / Cloud Run / Hetzner). Long-lived
process, so the in-memory decoded-image and catalogue caches stay warm across
requests (unlike Vercel lambdas).

## Notes / debt

- Domain logic (`lib/score-details`, `lib/rating-calculator`,
  `server/services/*`, …) is **copied** from `apps/main`, not shared — the
  upcoming catalogue PR extracts these into a shared package; reconcile then.
- `apps/main` owns the `/api/export-image`, `/api/last-credit` and
  `/api/daily-plays` routes. Each game's server module builds the message, and
  the routes mint a short-lived signed token and 302 to this service's `/img`
  (web) or POST a signed Discord delivery token to `/discord/render` (Discord
  followup). See `apps/main/src/lib/render-token.ts` and `render-client.ts`.
