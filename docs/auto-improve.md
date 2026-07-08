# Optional: weekly self-tuning

freeloader logs every delegation to `mcp-server/logs/usage.jsonl`. That log is enough to keep the
setup honest over time — which models actually serve, what fails, whether you're delegating things
that aren't worth the round-trip. This optional job reads that log once a week and makes small,
git-tracked tweaks.

It's genuinely optional. Skip it if you'd rather tune by hand.

## What it does

A weekly launchd job runs a headless `claude -p` with the prompt in
[`examples/auto-improve/auto-improve-prompt.md`](../examples/auto-improve/auto-improve-prompt.md).
The agent:

- Counts new `delegate_task` calls since its last run. Fewer than 20 → it does nothing.
- Otherwise looks for failure patterns, stale model ids (a `task` hint that always reroutes), and
  over-delegation, then makes small edits to the skill or the `TASK_MODEL` map.
- Commits anything it changes, so every tweak is visible in `git log` and reversible.
- Writes a short summary to `logs/auto-improve.log`.

## Safety

Three guardrails, because it edits files unattended:

- **Git.** Keep both the MCP server and the skill under version control; the job commits its
  changes. `git revert` undoes anything you don't like.
- **The 20-call gate.** No meaningful data, no edits. Most weeks are a no-op.
- **A scoped prompt.** It's told to touch only the skill and the server source, never to change the
  skill's name, remove the fallback behavior, or print secrets.

It runs `claude -p --dangerously-skip-permissions` because there's no terminal to approve tool use
in an unattended job. That flag is broad, so the git + gate + scoped-prompt combination is what
keeps it safe. Read the prompt before enabling it and decide for yourself.

## Install

```bash
cp examples/auto-improve/auto-improve.sh        /absolute/path/to/freeloader/
cp examples/auto-improve/auto-improve-prompt.md /absolute/path/to/freeloader/
chmod +x /absolute/path/to/freeloader/auto-improve.sh
```

Edit the paths at the top of `auto-improve.sh`, then schedule it with the launchd template
[`examples/launchd/autoupdate.plist.template`](../examples/launchd/autoupdate.plist.template)
(same `sed` + `bootstrap` pattern as [autostart.md](autostart.md)). It defaults to Mondays at 11:00.

Trigger a dry run any time:

```bash
bash /absolute/path/to/freeloader/auto-improve.sh
cat  /absolute/path/to/freeloader/logs/auto-improve.log
```

## Cost

One headless Claude run per week, usually a no-op. Cheap, but not free — it uses your Claude
account. Change the cadence in the plist, or don't install it at all.
