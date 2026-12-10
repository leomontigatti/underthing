<img src="assets/icon.svg" width="64" height="64" alt="">

# underthing

underthing's code, as a pnpm workspace:

| Folder      | What                                                         | Worker               |
| ----------- | ------------------------------------------------------------ | -------------------- |
| `site/`     | The website at <https://underthing.dev>                      | `underthing-site`    |
| `channel/`  | The WhatsApp channel service products use (not deployed yet) | `underthing-channel` |
| `contract/` | The types of the channel's contract with each product        | none                 |

Install once at the root with `pnpm install`; run a package's scripts from its
folder. Node is pinned in `.nvmrc`, pnpm in `packageManager`.

## Checks

| Where              | What runs                                                                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Each agent edit    | `.agents/hooks/format-edited-file.sh` formats the file; at the end of a turn `.agents/hooks/stop-typecheck-lint.sh` blocks on a red `vp check` (wired in `.claude/settings.json` and `.codex/hooks.json`) |
| Each commit        | `.githooks/pre-commit`: gitleaks over the staged diff (skipped with a warning when not installed), `vp staged` (format and lint fixes), `pnpm check`, and a warning from `check:test-edits`               |
| Each PR and `main` | `ci.yml`: `checks` (gitleaks over the PR's commits, `pnpm audit --prod`, `pnpm check`, `pnpm test`, the site's build, `check:html` and `check:todos`) and `actions-gate` (zizmor and actionlint)          |
| Each PR            | `pr-title` (a conventional commit with an English subject), `test-edits` (no test on `main` deleted or weakened, unless the owner adds `allow-test-edits`) and `review-record` (`docs/agents/review.md`)  |
| GitHub             | Secret scanning with push protection refuses a push that carries a known provider's token                                                                                                                 |
| `main`             | The ruleset `main`: changes arrive only by a squashed PR whose five checks above pass; no force push, no deletion, no bypass                                                                              |

Root commands:

```sh
pnpm check          # vp check (Oxlint type-aware, Oxfmt, types), then each package's check
pnpm check:fix      # the lint and format fixes
pnpm test           # the scripts' tests (Vite+), then each package's tests
```

Lint and format are Vite+ (`vite.config.ts`, modelled on mirana's): Oxlint's
correctness rules pinned one by one, the type-aware rules, and a ban on
`fetch` outside `channel/src/graph-api.ts`. A rule is turned off for one line
only, with `// oxlint-disable-next-line <rule> -- <why>`. Vite+ runs only the
lint, the format and the scripts' tests: each package keeps its own build and
tests.

`pnpm install` wires the git hook (the root `prepare` script sets
`core.hooksPath`). gitleaks reads `.gitleaks.toml`; install it from its
[releases](https://github.com/gitleaks/gitleaks/releases) into `~/.local/bin`.
Dependabot bumps only the Actions pins; the npm packages and the hand-pinned
tools move by [docs/dependency-updates.md](docs/dependency-updates.md), a weekly
T3 task. A Dependabot PR touches `.github/workflows/`, so it merges only once
its `## Review` record has the full tier.

## The site

Who underthing is, its privacy policy and data deletion instructions. Its first
job is Meta business verification (and WhatsApp Tech Provider): Meta checks that
the site shows the same legal identity as the verification documents, over
HTTPS, and the Meta app needs a public privacy policy URL.

Plain HTML written by a TypeScript build script (`site/src/build.ts`, run by
Node with no framework), no client JavaScript. Each page is a module in
`site/src/pages/` whose body is an `html` template (`site/src/html.ts`, which
escapes every value); `site/src/layout.ts` wraps it in the head, header and
footer and inlines `site/src/styles/site.css`. Served by a Cloudflare Worker
with static assets only (no Worker script).

### Pages

| Spanish (default)       | English             | What                       |
| ----------------------- | ------------------- | -------------------------- |
| `/`                     | `/en`               | Home                       |
| `/privacidad`           | `/en/privacy`       | Privacy policy (**draft**) |
| `/eliminacion-de-datos` | `/en/data-deletion` | Data deletion instructions |

Plus `/sitemap.xml` (with hreflang pairs), `/robots.txt`, `/favicon.svg` and a
404 page. The legal identity, contact details and the page map live in
[`site/src/site.ts`](site/src/site.ts).

Terms of service: not written yet. Add `/terminos` and `/en/terms` before the
app is offered to practices beyond the first one.

### Develop

```sh
pnpm install        # at the root, once (Node 22.18 or later runs the build's TypeScript)
cd site
pnpm build          # static site in dist/
pnpm check          # tsc (types)
pnpm check:html     # validate dist/**/*.html (run after build)
pnpm check:todos    # fail if the build still shows a TODO marker
pnpm preview        # build, then serve dist/ through the Worker (wrangler dev, local)
                    # http://localhost:8787
```

Missing facts (contact email, AI provider...) render as yellow `TODO` markers
on the page, and `check:todos` lists them.

### Deploy

Live at <https://underthing.dev>: Worker `underthing-site`, with
`underthing.dev` attached as its custom domain in `site/wrangler.jsonc`. Every
deploy needs the owner's go-ahead in the thread.

1. `pnpm exec wrangler login` (once per machine).
2. `pnpm run deploy` in `site/`: builds, validates the HTML, refuses to continue while a TODO marker is left,
   then `wrangler deploy`.
3. Check the pages load over HTTPS.

The zone also holds `panel.underthing.dev` (DNS only, pointing at the Coolify
server): never touch that record. Before any DNS or domain change, read
`~/.t3/projects/infra/README.md` and `AGENTS.md`.

#### Email

`hola@underthing.dev` is forwarded to the owner's inbox by Cloudflare Email
Routing (Cloudflare dashboard → underthing.dev → Email → Email Routing). Its
MX, SPF and DKIM records at the apex belong to Email Routing.

### Before Meta verification

- Resolve every TODO (`pnpm check:todos`).
- Have counsel review the privacy policy.
- The legal name on the page must read exactly as on the ARCA certificate:
  `Monti Gatti Leo`, CUIT `20-34880219-5`.

## The channel

The Meta app's side of WhatsApp for every product that uses it (mirana's
ADR-0018 to ADR-0020): Embedded Signup, the webhook, the Graph API, each
customer's sealed token, and the routing of each event to its product's
customer. Products call it through a service binding whose `props` name them
(`{ "product": "mirana", "contractVersion": 1 }`, entrypoint
`WhatsappChannel`); it calls each product's `ChannelProduct` entrypoint
through its own binding `PRODUCT_<NAME>`. The contract is in `contract/`;
what each file does is in [`channel/README.md`](channel/README.md).

```sh
cd channel
pnpm check   # generated runtime types up to date, then tsc
pnpm test    # Vitest in workerd
pnpm types:generate   # after a wrangler.jsonc or wrangler change
```

### Deploy (not done yet; each step needs the owner's go-ahead)

Worker `underthing-channel` at `channel.underthing.dev` (`channel/wrangler.jsonc`).
The two Workers bind each other, so the order matters (mirana's ADR-0019 §
Consequences). mirana still runs as the Worker `underthing` at
app.underthing.dev, which is Meta's webhook callback today.

The channel's directory starts empty: a number reaches a product only once
it connects through the channel's signup. That is safe while no customer is
connected (mirana's ADR-0018); a number connected before the move signs up
again through the channel before Meta's callback moves.

1. mirana deploys under its own name, `mirana`, at its own address,
   exporting its `ChannelProduct` entrypoint, without its binding to the
   channel yet. It must already run contract 1.1: the channel returns
   `outcomeUnknown` and `invalidFinish`, which a product on 1.0 would misread
   (`contract/README.md` § Changes). The same holds for every product the
   channel binds, before each deploy of the channel.
2. Create the channel's secrets in the account's Secrets Store (one store per
   account; `pnpm exec wrangler secrets-store store list --remote`, or
   `pnpm exec wrangler secrets-store store create <name> --remote` if there
   is none), each with the scope `workers`:
   `pnpm exec wrangler secrets-store secret create <store-id> --name <name>
   --scopes workers --remote`, which prompts for the value, so it stays out
   of the shell's history. The names are the `secret_name`s in
   `channel/wrangler.jsonc`: the Meta app's secret, the webhook's verify
   token (a new random string) and the encryption key
   (`openssl rand -base64 32`). Then set the store's id as `store_id` in
   `channel/wrangler.jsonc` (an id, not a secret) and commit it. The deploying
   token needs the "Account Secrets Store Edit" permission (or the Secrets
   Store Deployer role).
3. Deploy the channel with its configuration in the same step, so no Worker
   runs without it: write `META_APP_ID` and `WHATSAPP_SIGNUP_CONFIG_ID` to a
   file outside the repository and run
   `pnpm exec wrangler deploy --secrets-file <file>` in `channel/`. The
   deploy binds the store's secrets and `mirana`, and attaches
   `channel.underthing.dev` as its custom domain, which creates its DNS
   record: read `~/.t3/projects/infra/README.md` and `AGENTS.md` first.
   Delete the file afterwards.
4. mirana adds its binding to `underthing-channel` and redeploys.
5. In Meta's app dashboard:
   - WhatsApp → Configuration: callback URL
     `https://channel.underthing.dev/whatsapp/webhook` with the new verify
     token; subscribe the fields `messages`, `smb_message_echoes`, `history`,
     `smb_app_state_sync`, `account_update`, `message_template_status_update`,
     `template_category_update` and `phone_number_quality_update`.
   - Facebook Login for Business → Settings: Deauthorize callback URL
     `https://channel.underthing.dev/meta/deauthorize`; add mirana's address
     to the allowed domains for the JavaScript SDK (mirana's page launches
     Embedded Signup).
6. Connect a test number through mirana and check that a message reaches it,
   and that removing the app from the test business fails the connection
   (`channel/README.md` § Decisions: the deauthorize callback's user id is
   not confirmed by Meta's documentation).
7. Delete the old `underthing` Worker once nothing reaches it.
