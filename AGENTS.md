# underthing: guide for coding agents

underthing is the owner's business: a pnpm workspace whose packages, commands
and deploy steps are in [README.md](README.md).

This repository is public: never commit a secret, a token, a customer's data or
anything personal the owner has not published.

Edits, commits and PRs go through the checks in README.md § Checks. Never skip
the git hook with `--no-verify`; fix what it finds. A gitleaks finding that is
not a secret is allowlisted in `.gitleaks.toml` with a comment, never by
rewording the line to dodge the rule.

- **Implementing** (a feature, a fix, any code change): use the `implement`
  skill before editing. Investigating before editing, and the thread's branch
  and worktree: the `implement` skill's `THREADS.md`.
- Validate any change with `pnpm check` at the root (lint, format, types), then
  the package's own commands below.
- A PR title is a conventional commit with an English subject (squash-merged
  as the subject on `main`).
- Tests on `main` only grow: deleting or weakening one needs the owner's
  `allow-test-edits` label.

## The site (`site/`)

- No framework and no client JavaScript unless a page cannot work without it.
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

## Rules for every package

- **Legal identity matches the ARCA certificate exactly**: `Monti Gatti Leo`
  (or all uppercase), CUIT `20-34880219-5`. Never reordered ("Leo Monti
  Gatti") or otherwise varied: Meta business verification compares it with the
  documents. Never use "Rubens" (a customer's brand) on the site.
- **Nothing personal goes on the site without the owner's say-so**: a fact
  `site/src/site.ts` has not settled yet is a TODO there, and ask.
- **No deploy without a go-ahead in the thread**: `wrangler deploy`, a
  Worker's secret or route, DNS records, custom domains, Cloudflare Email
  Routing, a Meta app setting. Each needs its own go-ahead; the channel's
  order is in README.md § The channel. Before any DNS or domain change, read
  `~/.t3/projects/infra/README.md` and `AGENTS.md`. Never touch
  `panel.underthing.dev` (DNS only, points at the Coolify server).
- Pushing a branch and opening a PR are fine; merging to `main` is the owner's,
  except under the grant below.
- **Merging, standing permission from the owner**: you may merge a PR you
  opened without asking when it changes only files under `docs/`, or is the
  weekly dependency update PR that
  [dependency-updates.md](docs/dependency-updates.md) describes, once every
  check passed, the review left no open finding or **ask**, and the branch
  merges clean (`gh pr merge <n> --squash --match-head-commit <head sha>`).
  This grant is the ask the `babysit-pr` skill and `THREADS.md` wait for.
  Every other PR's merge stays the owner's.
- The Spanish page (Argentina, `vos`) is the original; change its English
  copy in the same commit, and bump `LAST_UPDATED` in `site/src/site.ts` when
  a policy changes.
- The privacy policy is a draft until counsel reviews it (noted at the top of
  its source file, not on the page).
