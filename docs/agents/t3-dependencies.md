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

### scheduled-task-weekly

- **Relies on:** a T3 scheduled task with a `fixed_time` schedule runs on its weekday while the
  owner's laptop and T3 are up, with no turn active. "Weekly dependency updates" runs Thursdays
  at 09:00 and is bound to no thread, so each run starts in a new thread, which `t3.json`'s
  `defaultThreadEnvMode: worktree` puts in its own worktree and branch, set up by the `t3.json`
  setup script. Nothing relies on the worktree's base commit (the run merges `origin/main`
  first), nor on a missed run being made up later: the next run updates to the newest versions
  anyway.
- **Used by:** [dependency-updates.md](../dependency-updates.md) § The scheduled task
- **Breaks if:** T3 stops running scheduled tasks unattended, or starts an unbound task's run in
  the project root instead of a worktree (the run's branch and PR then land in the main
  checkout). npm packages and the hand pins then stop being bumped, and nothing else says so.

## Watching

None.

## Ready

None.

## Resolved

None.
