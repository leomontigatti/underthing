<img src="assets/icon.svg" width="64" height="64" alt="">

# underthing

underthing's code, as a pnpm workspace:

| Folder      | What                                                  | Worker               |
| ----------- | ----------------------------------------------------- | -------------------- |
| `site/`     | The website at <https://underthing.dev>               | `underthing-site`    |
| `channel/`  | The WhatsApp channel service products use             | `underthing-channel` |
| `contract/` | The types of the channel's contract with each product | none                 |

Install once at the root with `pnpm install`; run a package's scripts from its
folder, or from the root with `pnpm --filter <package> <script>`. Node is pinned
in `.nvmrc`, pnpm in `packageManager`. Node 25 and later ship without Corepack,
so on a fresh Node install pnpm comes first: `npm install -g corepack`, then
`corepack enable`, and pnpm runs the version in `packageManager` (or install
pnpm itself, <https://pnpm.io/installation>).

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
tools move by [docs/agents/dependency-updates.md](docs/agents/dependency-updates.md), a
weekly T3 workflow. A Dependabot PR touches `.github/workflows/`, so it merges only once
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
pnpm install        # at the root, once (the Node in `.nvmrc`; `engines.node` is the floor)
cd site
pnpm build          # static site in dist/
pnpm check          # tsc (types)
pnpm check:html     # validate dist/**/*.html (run after build)
pnpm check:todos    # fail if the build still shows a TODO marker
pnpm preview        # build, then serve dist/ from the Workers runtime (local,
                    # scripts/preview.ts): http://localhost:8787
```

Missing facts (contact email, AI provider...) render as yellow `TODO` markers
on the page, and `check:todos` lists them.

### Deploy

Live at <https://underthing.dev>: Worker `underthing-site`, with
`underthing.dev` attached as its custom domain in `site/cloudflare.config.ts`,
which also sets how `dist/` is served. Every deploy needs the owner's go-ahead
in the thread.

1. `pnpm exec cf auth login` (once per machine; `cf` keeps its own credentials).
2. Record the live version's id: `pnpm exec cf workers deployments list --worker underthing-site`.
3. Check first: `pnpm build`, then `pnpm exec cf deploy ./dist --dry-run` in
   `site/` writes what it would upload to
   `.cloudflare/output/v1/workers/default/worker.config.json`. It sends
   nothing and does not compare with the live Worker, so compare that file by
   eye with the dashboard's **Settings → Domains & Routes**: the domain
   `underthing.dev`, workers.dev and Preview URLs both on, and no bindings.
4. `pnpm run deploy` in `site/`: builds, validates the HTML, refuses to continue while a TODO marker is left,
   then `cf deploy ./dist`, which uploads `dist/` as an assets-only Worker.
5. Check the pages load over HTTPS. If they do not, serve the recorded version
   again (§ The channel's rollback, with `--worker underthing-site`).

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
pnpm types:generate   # after a cloudflare.config.ts or cf change
```

### Deploy (each step needs the owner's go-ahead)

Worker `underthing-channel` at `channel.underthing.dev`, configured in
`channel/cloudflare.config.ts`; the repo's own `cf`, run as `pnpm exec cf`
in `channel/`, builds it with the Vite plugin (`channel/vite.config.ts`) and
deploys it. Sign in once per machine with `pnpm exec cf auth login`.

1. **Check first**, in this order, and stop on any mismatch:
   - `pnpm exec cf durable-objects namespaces list --per-page 1000` shows
     `WhatsappDirectory` and `WhatsappConnection` as `underthing-channel`'s
     only namespaces, each with `use_sqlite: true`: what `exports` declares,
     and what keeps their objects. Note each id. This comes first: setting a
     secret below deploys a version.
   - `pnpm exec cf workers secrets list --worker underthing-channel` lists
     `META_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` and `CHANNEL_ENCRYPTION_KEY`,
     which the deploy requires, and `META_APP_ID` and
     `WHATSAPP_SIGNUP_CONFIG_ID`, without which the signup is off.
   - `pnpm exec cf deploy --dry-run` builds and checks the upload without
     sending it, and prints the bindings: `DIRECTORY`, `CONNECTIONS` and
     `PRODUCT_MIRANA` (`mirana#ChannelProduct`). It does not compare with
     the live Worker, nor show what Cloudflare does with the objects:
     compare `.cloudflare/output/v1/workers/default/worker.config.json` by
     eye with the dashboard's **Settings**: the same bindings, the domain
     `channel.underthing.dev`, workers.dev and Preview URLs off, and the two
     classes under `exports`, none added or removed.
   - Every product the channel binds runs the contract version the channel
     implements (`contract/README.md` § Changes).
2. **Record the live version's id**:
   `pnpm exec cf workers deployments list --worker underthing-channel`.
3. **Deploy**: `pnpm exec cf deploy`. Afterwards each namespace keeps the id
   noted in step 1. A different id means the objects were not carried over:
   stop, deploy nothing more, and take it to the owner; a rollback serves old
   code but does not bring a namespace back. A class created, deleted or
   renamed in `exports` is a one-way door for the same reason.
4. **Check it**: Meta's webhook handshake at
   `https://channel.underthing.dev/whatsapp/webhook` still answers, and a
   product's inbox still receives a message.

**Rollback**: `pnpm exec cf workers deployments create --worker
underthing-channel --strategy percentage --versions
'[{"version_id":"<recorded>","percentage":100}]'` serves the recorded
version again; the dashboard's **Deployments** offers the same. `cf` has no
`rollback` command. A version from before a secret changed carries the old
value, and `cf` refuses it unless given `--bypass-deployment-checks`.

**Secrets** are the Worker's own: a change to one is
`pnpm exec cf workers secrets update <NAME> --worker underthing-channel --type secret_text`,
with the value on standard input, never as `--text` on the command line,
where the shell's history keeps it; it deploys a new version. A secret set
on the Worker stays across deploys whether `cloudflare.config.ts` declares it
or not. Never replace `CHANNEL_ENCRYPTION_KEY` once a number is connected: the
tokens it sealed would no longer open. **Logs**:
`pnpm exec cf observability tail --worker underthing-channel` (ids, counts
and codes only, never content).

### The move off mirana's Worker

Steps 1 to 5 and 7 are done: the channel was first deployed on 2026-12-16,
Meta's webhook and deauthorize callbacks point at it, and the old Worker
`underthing` is deleted. Step 6 waits for a spare WhatsApp Business number.
The two Workers bind each other, so the order matters (mirana's ADR-0019 §
Consequences).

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
2. Write the channel's secrets to a JSON file outside the repository,
   `{ "NAME": "value", … }` (JSON, not a dotenv file, which expands any `$`
   in a value), with the names in `channel/cloudflare.config.ts` and none of
   them exported in the shell, whose value would win:
   `META_APP_SECRET` (the Meta app's secret), `WHATSAPP_VERIFY_TOKEN`
   (`openssl rand -hex 32`), `CHANNEL_ENCRYPTION_KEY` (`openssl rand -base64 32`),
   `META_APP_ID` and `WHATSAPP_SIGNUP_CONFIG_ID`. They are the Worker's own
   secrets (§ Deploy).
3. Deploy the channel with its secrets in the same step, so no Worker runs
   without them: `env -u META_APP_SECRET -u WHATSAPP_VERIFY_TOKEN -u
   CHANNEL_ENCRYPTION_KEY -u META_APP_ID -u WHATSAPP_SIGNUP_CONFIG_ID pnpm exec
   cf deploy --secrets-file <file>` in
   `channel/`. Then
   `pnpm exec cf workers secrets list --worker underthing-channel` shows all five; one missing is
   set on its own (§ Deploy). The deploy binds `mirana`, and attaches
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
   and that removing the app from the test business's connected apps fails
   the connection (`channel/README.md` § Decisions).
7. Delete the old `underthing` Worker once nothing reaches it.
