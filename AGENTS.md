# underthing.dev: guide for coding agents

The business website: home, privacy policy, data deletion instructions, in
Spanish (Argentina, `vos`) with an English copy of each page under `/en/`.
[README.md](README.md) has the page map, commands and deploy steps.

## Stack and commands

- Astro, static output, no client JavaScript unless a page cannot work without
  it. Cloudflare Worker serving `dist/` as static assets (`wrangler.jsonc`).
- pnpm. Validate a change with `pnpm build && pnpm check && pnpm check:html`;
  look at it with `pnpm preview` (local only).
- Facts shown on pages (legal name, CUIT, contact, last-updated date, page map)
  live in `src/site.ts`. Pages read them from there; do not retype them.

## Rules

- **Legal identity matches the ARCA certificate exactly**: `Monti Gatti Leo`
  (or all uppercase), CUIT `20-34880219-5`. Never reordered ("Leo Monti
  Gatti") or otherwise varied: Meta business verification compares it with the
  documents. Never use "Rubens" (a customer's brand) on the site.
- **Nothing personal is published without the owner's say-so**: street
  address, email, phone. Leave a TODO in `src/site.ts` and ask.
- **No deploy without a go-ahead in the thread**: `wrangler deploy`, DNS
  records, custom domains, Cloudflare Email Routing. Each needs its own
  go-ahead. Before any DNS or domain change, read
  `~/.t3/projects/infra/README.md` and `AGENTS.md`. Never touch
  `panel.underthing.dev` (DNS only, points at the Coolify server).
- Creating the GitHub repo and pushing are outward-facing: ask first.
- The Spanish page is the original; change its English copy in the same commit,
  and bump `LAST_UPDATED` in `src/site.ts` when a policy changes.
- The privacy policy is a draft until counsel reviews it (noted at the top of
  its source file, not on the page).
