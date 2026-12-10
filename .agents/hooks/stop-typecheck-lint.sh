#!/usr/bin/env bash
#
# Stop hook, blocking. Wired from both `.claude/settings.json` and
# `.codex/hooks.json`. Ported from mirana's, without its fallow gates.
#
# A turn may not end on a red lint or type check: `vp check --no-fmt` runs
# Oxlint (type-aware) and the TypeScript check in one pass. Formatting is not in
# it, because the PostToolUse hook already formats every file the agent writes.
# Tests are not in it; they are the agent's to run for what it touched
# (AGENTS.md).
#
# It exits early where it buys nothing:
#
# - `SKIP_STOP_CHECKS` set: the documented local bypass.
# - Inside a GitHub Actions workflow: CI runs its own checks.
# - No changed path, tracked or untracked, the check could read: `.ts`,
#   `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`, `tsconfig*.json` and `package.json`.
#   `vite.config.ts` holds the lint configuration and is covered by `.ts`.
#
# Before the check, it blocks with one line when the dependencies are older than
# `pnpm-lock.yaml` (or `node_modules` is missing): a lint run against stale
# packages fails on imports, and that output reads as a code problem.
#
# On failure it exits 2 with the output on stderr, which both harnesses feed
# back to the agent. Every other failure is fail-open on purpose: a broken
# project dir must not wedge the session, which is also why `set -e` is absent.

set -uo pipefail

input="$(cat)"

if [ -n "${SKIP_STOP_CHECKS:-}" ]; then
  exit 0
fi

if [ -n "${GITHUB_WORKFLOW:-}" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}" || exit 0

# `--untracked-files=all` so an untracked directory's files are listed; `-z` so
# paths arrive unquoted.
changed="$(git status --porcelain --untracked-files=all -z 2>/dev/null | tr '\0' '\n')"
if ! printf '%s\n' "$changed" | grep -Eq '\.(ts|mts|cts|js|mjs|cjs)$|(^|/| )tsconfig[^/]*\.json$|(^|/| )package\.json$'; then
  exit 0
fi

# The newer of the two files pnpm writes on install: an install that finds
# nothing to do rewrites only the second.
installed="node_modules/.modules.yaml"
if [ node_modules/.pnpm-workspace-state-v1.json -nt "$installed" ]; then
  installed="node_modules/.pnpm-workspace-state-v1.json"
fi
if [ -f pnpm-lock.yaml ] && [ pnpm-lock.yaml -nt "$installed" ]; then
  echo "dependencies are older than pnpm-lock.yaml: run \`pnpm install --frozen-lockfile\`" >&2
  exit 2
fi

vp="./node_modules/.bin/vp"
[ -x "$vp" ] || exit 0

if output="$("$vp" check --no-fmt 2>&1)"; then
  exit 0
fi

if [ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null)" = "true" ]; then
  instruction="If you cannot fix this, say so explicitly and report the work as blocked."
else
  instruction="Fix this before ending the turn."
fi

printf '%s\n\n%s\n' "$output" "$instruction" >&2
exit 2
