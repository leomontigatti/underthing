# underthing: guide for coding agents

underthing is the owner's business. This repository is a pnpm workspace with
one package per folder, each deployed on its own:

- `site/`: the website at underthing.dev (home, privacy policy, data deletion
  instructions), in Spanish (Argentina, `vos`) with an English copy of each
  page under `/en/`.
- `contract/`: the types of the WhatsApp channel's contract with each product
  that uses it, such as mirana. A change to it is a change to every product:
  within a version only add (README in the folder).
- `channel/`: the WhatsApp channel service itself, the Worker
  `underthing-channel`. The decisions behind it and the contract are mirana's
  ADR-0018, ADR-0019 and ADR-0020
  (<https://github.com/leomontigatti/mirana/tree/main/docs/adr>).

[README.md](README.md) has the layout, commands and deploy steps. Run each
package's commands from its folder (`cd site && pnpm build`), or from the root
with `pnpm --filter <package> <script>`. Install once, at the root.

This repository is public: never commit a secret, a token, a customer's data or
anything personal the owner has not published.

Edits, commits and PRs go through the checks in README.md § Checks. Never skip
the git hook with `--no-verify`; fix what it finds. A gitleaks finding that is
not a secret is allowlisted in `.gitleaks.toml` with a comment, never by
rewording the line to dodge the rule. A lint rule is turned off for one line
only, with `// oxlint-disable-next-line <rule> -- <why>`, never by file.

- **Implementing** (a feature, a fix, any code change): use the `implement`
  skill before editing. Investigating before editing, and the thread's branch
  and worktree: the `implement` skill's `THREADS.md`.
- Validate any change with `pnpm check` at the root (lint, format, types), then
  the package's own commands below.
- A PR title is a conventional commit with an English subject (squash-merged
  as the subject on `main`). A PR body ends with the `## Review` record its
  tier needs (`docs/agents/review.md`).
- Tests on `main` only grow: deleting or weakening one needs the owner's
  `allow-test-edits` label.

## The site (`site/`)

- Plain HTML from a TypeScript build script (`src/build.ts`), no framework and
  no client JavaScript unless a page cannot work without it. A page is a module
  in `src/pages/` with an `html` template body; values go in as `${...}`, which
  `html` escapes. Cloudflare Worker serving `dist/` as static assets
  (`site/wrangler.jsonc`).
- Validate a change with `pnpm build && pnpm check && pnpm check:html` in
  `site/`; look at it with `pnpm preview` (local only).
- Facts shown on pages (legal name, CUIT, contact, last-updated date, page map)
  live in `site/src/site.ts`. Pages read them from there; do not retype them.

## The channel (`channel/`)

- Validate a change with `pnpm check && pnpm test` in `channel/` (Vitest in
  workerd; Meta is faked at `fetch`, products by `test/fake-product.ts`).
- Implement `contract/` exactly. If the channel needs a contract change, stop
  and say so: within a version only additions (`contract/README.md`).
- Never store or log a message's, history's, contact's or media's content, a
  token, a PIN, or a product's refusal reason (it may quote content). Logs
  carry ids, counts and codes; Meta's error text may be stored as a
  connection's `failureReason`, never logged.
- A token never leaves the connection's Durable Object: no result carries one,
  and it goes to Meta's own hosts only.
- A webhook call answers 200 only once every product stored its events; a
  throw is a 500 that Meta repeats for 7 days, so a malformed element becomes a
  `rejected` event, never a throw.
- No deploy, secret, route or Meta app change without the owner's go-ahead in
  the thread; the order is in README.md § The channel.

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
