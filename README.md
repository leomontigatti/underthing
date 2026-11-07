<img src="assets/icon.svg" width="64" height="64" alt="">

# underthing

The website at <https://underthing.dev>: who underthing is, its privacy policy
and data deletion instructions. Its first job is Meta business verification
(and WhatsApp Tech Provider): Meta checks that the site shows the same legal
identity as the verification documents, over HTTPS, and the Meta app needs a
public privacy policy URL.

Astro, static output, no client JavaScript. Served by a Cloudflare Worker with
static assets only (no Worker script).

## Pages

| Spanish (default)       | English             | What                        |
| ----------------------- | ------------------- | --------------------------- |
| `/`                     | `/en`               | Home                        |
| `/privacidad`           | `/en/privacy`       | Privacy policy (**draft**)  |
| `/eliminacion-de-datos` | `/en/data-deletion` | Data deletion instructions  |

Plus `/sitemap.xml` (with hreflang pairs), `/robots.txt`, `/favicon.svg` and a
404 page. The legal identity, contact details and the page map live in
[`src/site.ts`](src/site.ts).

Terms of service: not written yet. Add `/terminos` and `/en/terms` before the
app is offered to practices beyond the first one.

## Develop

```sh
pnpm install
pnpm dev            # http://localhost:4321
pnpm build          # static site in dist/
pnpm check          # astro check (types)
pnpm check:html     # validate dist/**/*.html (run after build)
pnpm check:todos    # fail if the build still shows a TODO marker
pnpm preview        # build, then serve dist/ through the Worker (wrangler dev, local)
```

Missing facts (contact email, AI provider...) render as yellow `TODO` markers
on the page, and `check:todos` lists them.

## Deploy

**Only with the owner's explicit go-ahead.** Nothing here has been deployed.

1. `pnpm exec wrangler login` (once per machine).
2. `pnpm run deploy`: builds, refuses to continue while a TODO marker is left,
   then `wrangler deploy` creates or updates the Worker `underthing-site`,
   reachable at its `*.workers.dev` URL.
3. Attach the custom domain, as its own go-ahead: in the Cloudflare dashboard,
   Workers & Pages → `underthing-site` → Settings → Domains & Routes → Add →
   Custom domain → `underthing.dev` (and `www.underthing.dev` if wanted).
   Cloudflare creates the DNS record and certificate. Or add
   `"routes": [{ "pattern": "underthing.dev", "custom_domain": true }]` to
   `wrangler.jsonc` and deploy again.
   - The zone already holds `panel.underthing.dev` (DNS only, pointing at the
     Coolify server). Never touch that record.
   - Before any DNS or domain change, read `~/.t3/projects/infra/README.md` and
     `AGENTS.md`.
4. Check `https://underthing.dev/privacidad` and the other pages load over HTTPS.

## Before Meta verification

- Resolve every TODO (`pnpm check:todos`).
- Have counsel review the privacy policy.
- The legal name on the page must read exactly as on the ARCA certificate:
  `Monti Gatti Leo`, CUIT `20-34880219-5`.
