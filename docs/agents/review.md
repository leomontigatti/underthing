# Review

How much review a change needs. The shared `pr` and `implement` skills
(leomontigatti/agent-workflow) read this file, and the `review-record` check
fails a PR whose `## Review` record is short of its tier.

## Review paths

A changed path matching a `full` line sends the whole PR to the full tier:
standards, spec, and correctness from both model families. A diff made only of
`quiet` paths (and the shared defaults, `QUIET_DEFAULT` in
leomontigatti/agent-workflow's `skills/implement/scripts/review.py`) needs only
the readback.

```review-paths
full tokens and secrets: ^channel/src/(secrets|cipher|connection|graph-api|deauthorize|webhook|env)\.ts$
full contract: ^contract/src/
full deploy config: (^|/)cloudflare\.config\.ts$
full legal identity: ^site/src/site\.ts$
full privacy policy: ^site/src/pages/privacy-(es|en)\.ts$
full checks: ^\.github/workflows/
full checks: ^\.githooks/
full checks: ^scripts/check-
full checks: ^docs/agents/review\.md$
full test discovery: (^|/)vite(st)?\.config\.ts$
quiet: ^\.github/(dependabot\.yml|pull_request_template\.md)$
quiet: ^t3\.json$
quiet: ^assets/
```

A `pull_request` workflow runs from the PR's own commit, so a PR can change the
gate that judges it: the gates read their scripts and these paths from `main`,
and a change to a CI gate takes the full tier. So does a change to which tests
run, a `test` script in a `package.json`, but no path above catches it: raise
that review to the full tier yourself.

## Always ask

A finding in one of these areas is the owner's call:

- a token, a PIN or a key: where it is kept, what it is sent to, and what is
  logged (AGENTS.md § The channel);
- the contract: within a version only additions (`contract/README.md`);
- what the site publishes about the owner: the legal identity, the contact
  details and the privacy policy (AGENTS.md § Rules for every package).
