# T3 Code dependencies

What underthing's own workflows assume about T3 Code, beyond what the shared workflow's
`t3-dependencies.md` (in `leomontigatti/agent-workflow`) records for the shared skills, agents
and hooks. The `t3-update-review` skill reads both after every T3 update; agents don't need it for
everyday work.

Status of an entry:

- **active**: we rely on T3 behaving this way; an update that changes it breaks us.
- **watching**: a workaround for something T3 can't do (yet), or a workflow T3
  could do natively better, faster or cheaper. "Would improve if" is the exact
  condition that lets us simplify.
- **ready**: the condition is met in the installed T3, but we haven't adopted it yet.
- **resolved**: adopted; kept as history.

## Active

### setup-script-cwd

- **Relies on:** T3 runs the `runOnWorktreeCreate` script (`pnpm install --frozen-lockfile`) with
  the thread's worktree as its working directory. A thread with no worktree runs no setup at all
  (pingdotgg/t3code#18891); the one case that runs the script in the main checkout is a thread
  launched as `existing_worktree` on the project root, where `pnpm install --frozen-lockfile` is
  harmless.
- **Used by:** `t3.json`
- **Breaks if:** T3 runs the script from another directory. A new worktree then starts with no
  `node_modules`, so `pnpm check`, the git hook and the agent hooks in `.agents/hooks/` find no
  tools.

### workflow-weekly-update

- **Relies on:** T3 Labs → Workflows is on and runs `~/.t3/workflows/weekly-update.ts`, which updates
  this project after the ones on stack
  ([weekly-update.md](https://github.com/leomontigatti/stack/blob/main/docs/weekly-update.md) § The
  workflow). Its hourly tick makes up a run the laptop slept through, which a `fixed_time` scheduled
  task does not: the one this replaced lost the week of 2026-12-24. Here it needs an agent's
  `worktree` workspace from `origin/main` to run `t3.json`'s setup script.
- **Used by:** [dependency-updates.md](dependency-updates.md)
- **Breaks if:** Labs workflows are turned off or removed, an `every` tick stops firing after the
  laptop sleeps, or an agent's worktree no longer gets the setup script. npm packages and the hand
  pins then stop being bumped, and nothing else says so.

## Watching

None.

## Ready

None.

## Resolved

None.
