# underthing: guide for coding agents

underthing is the owner's business. This repository is a pnpm workspace with
one package per folder, each deployed on its own:

- `site/`: the website at underthing.dev (home, privacy policy, data deletion
  instructions), in Spanish (Argentina, `vos`) with an English copy of each
  page under `/en/`.
- `contract/`: the types of the WhatsApp channel's contract with each product
  that uses it, such as mirana. A change to it is a change to every product:
  within a version only add (README in the folder).
- `channel/` (coming): the WhatsApp channel service itself. The
  decisions behind them are mirana's ADR-0018 and ADR-0019
  (<https://github.com/leomontigatti/mirana/tree/main/docs/adr>).

[README.md](README.md) has the layout, commands and deploy steps. Run each
package's commands from its folder (`cd site && pnpm build`), or from the root
with `pnpm --filter <package> <script>`. Install once, at the root.

This repository is public: never commit a secret, a token, a customer's data or
anything personal the owner has not published.

## The site (`site/`)

- Astro, static output, no client JavaScript unless a page cannot work without
  it. Cloudflare Worker serving `dist/` as static assets (`site/wrangler.jsonc`).
- Validate a change with `pnpm build && pnpm check && pnpm check:html` in
  `site/`; look at it with `pnpm preview` (local only).
- Facts shown on pages (legal name, CUIT, contact, last-updated date, page map)
  live in `site/src/site.ts`. Pages read them from there; do not retype them.

## Rules for every package

- **Legal identity matches the ARCA certificate exactly**: `Monti Gatti Leo`
  (or all uppercase), CUIT `20-34880219-5`. Never reordered ("Leo Monti
  Gatti") or otherwise varied: Meta business verification compares it with the
  documents. Never use "Rubens" (a customer's brand) on the site.
- **Nothing personal is published without the owner's say-so**: street
  address, email, phone. Leave a TODO in `site/src/site.ts` and ask.
- **No deploy without a go-ahead in the thread**: `wrangler deploy`, DNS
  records, custom domains, Cloudflare Email Routing. Each needs its own
  go-ahead. Before any DNS or domain change, read
  `~/.t3/projects/infra/README.md` and `AGENTS.md`. Never touch
  `panel.underthing.dev` (DNS only, points at the Coolify server).
- Pushing a branch and opening a PR are fine; merging to `main` is the owner's.
- The Spanish page is the original; change its English copy in the same commit,
  and bump `LAST_UPDATED` in `site/src/site.ts` when a policy changes.
- The privacy policy is a draft until counsel reviews it (noted at the top of
  its source file, not on the page).
