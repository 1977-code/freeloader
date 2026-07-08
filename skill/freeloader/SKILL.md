---
name: freeloader
description: >-
  Offload cheap, bulk, or low-stakes subtasks to a free local model via the freeloader
  `delegate_task` tool (backed by a self-hosted freellmapi router) instead of spending
  Claude's own budget. Use this whenever a task is repetitive or high-volume language work
  a small free model can handle — summarizing long text, drafting boilerplate, quick
  classification or tagging, extracting fields from many records, translating, rephrasing,
  or generating routine code stubs — even when the user never says "delegate" or "router".
  Reach for it especially when you're about to run the same mechanical step across many
  items, or want to conserve budget on work that doesn't need full reasoning. Do NOT use it
  for work needing the conversation's context, high accuracy, or careful multi-step reasoning.
---

# freeloader — delegate the grunt work

`delegate_task` forwards a self-contained prompt to a free model through a local freellmapi
router. Routine, high-volume language work doesn't need a premium model — send it to a free
one and keep your own budget for the parts that need judgment.

Delegation is an optimization, not a dependency. If it fails, you do the task yourself.

## When to delegate

Self-contained, routine, tolerant of an ordinary model's quality:

- **Summarizing / condensing** — long articles, transcripts, logs.
- **Classification / tagging** — sentiment, category, priority, language.
- **Extraction** — dates, names, amounts, URLs out of messy text.
- **Boilerplate** — README sections, docstrings, commit messages, changelog lines.
- **Translation / rephrasing** — tone shifts, shortening, cross-language.
- **Routine code stubs** — a small utility, a regex, a config snippet.
- **Bulk / repeated steps** — the same operation across many items (delegate each, keep the loop).

The test: you could brief a competent intern in a short paragraph and they'd do it without
watching the rest of the conversation.

## When to keep it yourself

- **Needs conversation context.** The delegate is blind to this chat, the files you've read,
  prior decisions. Inline everything into the prompt, or just do it yourself.
- **High accuracy or stakes.** Anything the user acts on directly, security-sensitive logic,
  output where a subtle mistake is costly.
- **Real multi-step reasoning.** Planning, cross-file debugging, weighing trade-offs.
- **Tiny tasks.** If it's a one-liner, the round-trip costs more than it saves.

## How to call it

`delegate_task({ prompt, task?, model?, system?, temperature?, max_tokens? })`

- `prompt` (required): the full instruction and all context the subtask needs.
- `task`: `cheap`/`auto` (router picks the cheapest healthy free model, default), `coding`,
  `reasoning`. The router reroutes on failure regardless, so a hint is a preference.
- `model`: pin a catalog id (see `list_models`); overrides `task`.
- `system`, `temperature`, `max_tokens`: as in any chat API.

`list_models()` shows what's available and confirms the backend is up.

## Write self-contained prompts

The delegate can't see this conversation. Whatever it needs goes in `prompt`. The most common
failure is a prompt that says "summarize the above" with no "above."

Weak: "Summarize this in one sentence."
Strong: "Summarize the following support ticket in one sentence, focusing on the customer's core
problem. Ticket: '<full text pasted here>'"

## Fallback is mandatory

On any failure, complete the work yourself and continue. The tool signals failure with text
starting `DELEGATION_FAILED`. When you see it: do the task yourself, don't present the failure as
a blocker, carry on as if delegation was never attempted. The backend can be down; that's fine —
the fallback is why this stays safe to reach for.

## Tuning over time

Every call is logged to the MCP server's `logs/usage.jsonl` (fields: `ts`, `tool`, `task`,
`requested`, `routedVia`, `ok`, `status`, `latencyMs`, `totalTokens`, `error`). To review or tune:
watch for recurring failures, cases where a pinned model always reroutes (its id is stale — fix the
`TASK_MODEL` map in the server source), and over-delegation of tiny tasks.
