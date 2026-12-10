<img src="assets/icon.svg" width="64" height="64" alt="">

# underthing

underthing's code, as a pnpm workspace:

| Folder      | What                                                                 | Worker              |
| ----------- | -------------------------------------------------------------------- | ------------------- |
| `site/`     | The website at <https://underthing.dev>                              | `underthing-site`   |
| `channel/`  | The WhatsApp channel service products use (coming)                   | `underthing-channel` |
| `contract/` | The types of the channel's contract with each product (coming)       | none                |

Install once at the root with `pnpm install`; run a package's scripts from its
folder.

## The site

Who underthing is, its privacy policy and data deletion instructions. Its first
job is Meta business verification (and WhatsApp Tech Provider): Meta checks that
the site shows the same legal identity as the verification documents, over
HTTPS, and the Meta app needs a public privacy policy URL.

Astro, static output, no client JavaScript. Served by a Cloudflare Worker with
static assets only (no Worker script).

### Pages

| Spanish (default)       | English             | What                        |
| ----------------------- | ------------------- | --------------------------- |
| `/`                     | `/en`               | Home                        |
| `/privacidad`           | `/en/privacy`       | Privacy policy (**draft**)  |
| `/eliminacion-de-datos` | `/en/data-deletion` | Data deletion instructions  |

Plus `/sitemap.xml` (with hreflang pairs), `/robots.txt`, `/favicon.svg` and a
404 page. The legal identity, contact details and the page map live in
[`site/src/site.ts`](site/src/site.ts).

Terms of service: not written yet. Add `/terminos` and `/en/terms` before the
app is offered to practices beyond the first one.

### Develop

```sh
pnpm install        # at the root, once
cd site
pnpm dev            # http://localhost:4321
pnpm build          # static site in dist/
pnpm check          # astro check (types)
pnpm check:html     # validate dist/**/*.html (run after build)
pnpm check:todos    # fail if the build still shows a TODO marker
pnpm preview        # build, then serve dist/ through the Worker (wrangler dev, local)
```

Missing facts (contact email, AI provider...) render as yellow `TODO` markers
on the page, and `check:todos` lists them.

### Deploy

Live at <https://underthing.dev>: Worker `underthing-site`, with
`underthing.dev` attached as its custom domain in `site/wrangler.jsonc`. Every
deploy needs the owner's go-ahead in the thread.

1. `pnpm exec wrangler login` (once per machine).
2. `pnpm run deploy` in `site/`: builds, refuses to continue while a TODO marker is left,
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
