# Dependency updates

The npm packages and the tools pinned by hand are bumped by a weekly T3
scheduled task, not by Dependabot: a bump often needs an edit beside it (a
checksum, a code fix), and Dependabot can only bump. Dependabot still bumps
the Actions pins (`.github/dependabot.yml`). This file is the task's procedure;
the task's prompt only points here, so the procedure is reviewed like code.
Adapted from mirana's `docs/agents/dependency-updates.md`.

## The scheduled task

- **Where:** T3 on the owner's laptop, project `underthing`, every Thursday
  at 09:00 local time (mirana's runs on Wednesday). It runs only while the
  laptop and T3 are up; a missed week is caught up by the next run, since
  every run updates to the newest versions. Changing or pausing the
  schedule needs the owner's go-ahead.
- **What it does:** each run starts a new thread, and `t3.json`'s
  `defaultThreadEnvMode: worktree` gives it its own worktree and branch,
  installed by `t3.json`'s setup script. Its prompt:

  > Update the dependencies by docs/dependency-updates.md § The run. This run
  > is unattended: there is no user to ask, so make every call yourself.

## The run

0. **Start from `origin/main`:** `git fetch origin && git merge --ff-only
   origin/main`, then `pnpm install --frozen-lockfile`.
1. **Update within each range:** `pnpm update -r`. It moves every caret range
   and every transitive dependency, and never crosses a major (on `0.x`, never
   a minor). `minimumReleaseAge` in `pnpm-workspace.yaml` stays in force: a
   version too new waits for next week, and the run never adds a
   `minimumReleaseAgeExclude` entry.
2. **Move the exact pins** within their major, which `pnpm update` leaves
   alone: `pnpm update <package>@<major>`, then `pnpm add -E` the version it
   resolved.
3. **Move the hand pins within their major:** gitleaks, actionlint, zizmor,
   Node and pnpm, each to its newest release in the same major that is at
   least three days old.
   - gitleaks and actionlint: the version and its checksum together in
     `.github/workflows/ci.yml`, the checksum read from the release's
     `*_checksums.txt` for the asset CI downloads (`linux_x64` for gitleaks,
     `linux_amd64` for actionlint).
   - zizmor: `zizmor==<version>` in `ci.yml`.
   - Node: `.nvmrc`. `engines.node` is a floor and moves only when the code
     needs a newer Node.
   - pnpm: `packageManager` in `package.json`, then `pnpm install`.
4. **Validate the whole tree:** `pnpm check`, `pnpm test`, and in `site/`
   `pnpm build && pnpm check:html`. A `cf` bump changes the channel's
   generated runtime types: `pnpm types:generate` in `channel/`, and commit
   `worker-configuration.d.ts` with the bump.
5. **Fix what breaks, or hold the package back.** A fix is code like any
   other. A package the run cannot fix goes back to its old version and into
   `updateConfig.ignoreDependencies` in `pnpm-workspace.yaml`, with a comment:
   what breaks, and the issue opened for it. A new lint finding from a lint
   update is fixed in the code, or the package is held back the same way.
6. **Audit:** `pnpm audit --audit-level high`. The PR names each high or
   critical advisory still open, its path (`pnpm why <package>`), and whether
   it reaches a Worker (`pnpm audit --prod`, which CI gates on) or only the
   tooling. The run adds no `overrides` or `audit.ignore` entry: the owner
   decides those.
7. **List the majors waiting:** `pnpm outdated -r --format json`; each one no
   open issue tracks gets an issue titled `Update <package> to <version>`,
   linking its release notes. The run bumps no major.
8. **Open the PR**, titled `build(deps): update the dependencies for the week
   of <date>`, written by the `pr` skill: what moved (from, to), what was held
   back, the audit's findings and the majors waiting. When nothing moved, no
   PR: the thread's last message carries the audit and the majors. The thread
   sees the PR through CI and review, and merges it when AGENTS.md's **Merging**
   bullet allows.

## A major's PR

For an agent asked to take a major's issue (step 7 of the run). One PR per
package, with only the packages that must move with it, so a bad major reverts
alone.

1. **Start from `origin/main`**, as step 0 of the run does, then move the
   package to the newest version of the new major that `minimumReleaseAge`
   allows: `pnpm --filter <workspace> add <package>@<major>` (`@0.<minor>` on
   `0.x`) in each workspace that has it (`pnpm add -w` for the root), with `-D`
   for a dev dependency and `-E` for an exact pin. A hand pin moves in the files
   step 3 of the run names. When no version is old enough, say so on the issue
   and stop.
2. **Read every release's notes** between the two versions against this
   repository. For each breaking change, find where the repository uses what
   changed, and fix it.
3. **Validate** as step 4 of the run says. A `miniflare` major also needs
   `pnpm preview` in `site/`, its only use, to serve the pages.
4. **Open the PR** titled `build(deps): update <package> to <version>`, written
   by the `pr` skill. Above `## Review`, a `## Release notes` section lists each
   breaking change, and where it touches this repository (`file:line`, and the
   fix) or that it does not. The body ends with `Closes #N`. When the tree
   cannot pass, open no PR: comment on the issue with what breaks and where.
5. Babysit it, and merge it when the shared merge grant allows; otherwise leave
   it ready for the owner, and say which line of the grant it fails.

## Kept for the owner

The shared merge grant lets an agent merge a major's PR, but never one that
moves these by a major. They run in production, or are the stack this project
chose, so a green tree says too little.

- **The runtime stack**: `cf` and every `@cloudflare/*` package.
- **The rest of the stack**: `vite-plus`, `vite` and `vitest` (the toolchain);
  `typescript`, `@nkzw/oxlint-config`, `@types/node`; `zod`; and the hand pins:
  Node, pnpm, gitleaks, actionlint and zizmor.

A package added to a `package.json` as part of the stack above joins the list in
the same PR.

## What stays by hand

- **A major**, of a package or of a hand pin (on `0.x`, a higher minor is a
  major): its issue (step 7 of the run), then, when an agent is asked to take
  it, a PR of its own (§ A major's PR).
- **A package in `updateConfig.ignoreDependencies`:** its comment says what has
  to happen before it moves again.
