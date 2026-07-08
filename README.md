# freeloader

[![build](https://github.com/1977-code/freeloader/actions/workflows/build.yml/badge.svg)](https://github.com/1977-code/freeloader/actions/workflows/build.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node](https://img.shields.io/badge/node-%E2%89%A518-brightgreen.svg)
![Claude Code](https://img.shields.io/badge/for-Claude%20Code-d97757.svg)

**Stop paying Opus prices for grunt work.**

freeloader gives Claude Code one extra tool: the ability to shove boring, high-volume jobs onto
free local models instead of your premium one. Summarizing, tagging, extracting fields,
translating, drafting boilerplate. None of it needs a frontier model. Send it somewhere free and
keep your Opus and Sonnet budget for the thinking.

It's a small [MCP](https://modelcontextprotocol.io) server plus a skill. Point it at a
[freellmapi](https://github.com/tashfeenahmed/freellmapi) router (a self-hosted proxy that spreads
requests across free providers) and Claude gains a `delegate_task` tool. Hand it a self-contained
job, get the answer back, tagged with whichever free model did the work.

## The problem

You ask Claude to label 500 support tickets, or condense a 40-page transcript, or write a docstring
for every function in a file. It does the work well, and it does it on a premium model. Across a
week of real use, a large share of your token bill turns out to be mechanical busywork that a small
free model would have handled fine.

freeloader moves that whole class of task off your main model. You still drive. Claude still decides
what to delegate and stitches the results together. It stops hand-typing the parts that don't need
its attention.

## What you get

- **`delegate_task`**: send one self-contained subtask to a free model. Pick a routing hint
  (`cheap`, `coding`, `reasoning`) or pin a specific model. The reply says which model served it.
- **`list_models`**: see what the router can reach and confirm it's alive.
- **Fallback in both directions.** The router retries across free providers when one is rate-limited
  or down. And when the whole backend is unreachable, the tool tells Claude to do the task itself.
  Delegation is an optimization, never a dependency. It cannot break your workflow.
- **A usage log** for every call, so you can see what gets delegated, how slow it was, and which
  models win. An optional weekly job can read that log and adjust the setup for you.

## Quick start

You need [Node.js](https://nodejs.org) 18+, [Claude Code](https://docs.claude.com/en/docs/claude-code),
and a running [freellmapi](https://github.com/tashfeenahmed/freellmapi). Then:

```bash
# build the server
cd mcp-server && npm install && npm run build

# register it (point at your freellmapi endpoint + token)
claude mcp add freeloader -s user \
  -e FREELLMAPI_BASE_URL=http://localhost:3001/v1 \
  -e FREELLMAPI_MODEL=auto \
  -e FREELLMAPI_API_KEY=freellmapi-YOUR-TOKEN \
  -- node "$PWD/build/index.js"

# install the skill
cp -r ../skill/freeloader ~/.claude/skills/freeloader
```

The full walkthrough, including how to find the token and keep the backend running, is in
**[docs/install.md](docs/install.md)**.

## Make Claude actually use it

Most "add a skill" guides skip the honest part: a skill alone won't consistently trigger for this.
Claude reaches for a skill when it can't do something on its own. Summarizing and tagging are things
it can do, so it does them and never consults the skill. Rewording the description won't fix that.

A standing rule that stays in context will. Drop a few lines into your `~/.claude/CLAUDE.md` telling
Claude to prefer `delegate_task` for bulk, repetitive work. The snippet lives in
[docs/install.md](docs/install.md#5-make-claude-actually-reach-for-it-recommended). With it in
place, Claude reaches for the free router on its own whenever it sees a list, a batch, or the same
operation repeated across many items.

## How it works

```
Claude Code  ──MCP (stdio)──▶  freeloader  ──HTTP──▶  freellmapi  ──▶  free providers
                               delegate_task           router            (Groq, Cerebras,
                                                        + fallback         Cloudflare, …)
```

freeloader stays thin on purpose. The hard parts (model catalog, key rotation, rate-limit handling,
retries) all live in freellmapi. freeloader is the adapter that lets Claude Code treat it as one
tool, with sensible defaults and a guarantee that a backend failure never blocks your task.

## Requirements

- Node.js 18+ (the server uses the built-in `fetch`)
- Claude Code
- A running freellmapi instance with a unified API key

## Extras

- Keep the backend running across reboots: **[docs/autostart.md](docs/autostart.md)**
- Let the setup tune itself weekly from its own logs: **[docs/auto-improve.md](docs/auto-improve.md)**

## Credits

- **[freellmapi](https://github.com/tashfeenahmed/freellmapi)** by tashfeenahmed does the routing.
  freeloader is a companion to it, not a replacement. Go star that project too.
- Built on the [Model Context Protocol TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk).

## License

MIT. See [LICENSE](LICENSE).

---

If freeloader saves you tokens, a star helps other Claude Code users find it. freeloader is an MCP
server and skill for Claude Code that offloads cheap, bulk subtasks to free local LLMs through a
self-hosted freellmapi router. A simple way to cut token cost without giving up your premium model
for the work that matters.
