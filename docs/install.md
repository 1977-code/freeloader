# Install

Roughly ten minutes. You need [Node.js](https://nodejs.org) 18+, [Claude Code](https://docs.claude.com/en/docs/claude-code), and a running freellmapi instance.

## 1. Get freellmapi running

freeloader is a thin layer over **freellmapi**, a self-hosted router that spreads requests
across free model providers with automatic fallback. It's a separate project — set it up first,
following its own instructions:

→ **https://github.com/tashfeenahmed/freellmapi**

Two things to note from that setup, needed below:

- The **port** it listens on (its default is `3001`; check your `.env`).
- The **unified API key** (a `freellmapi-…` token). freellmapi prints it once on first start;
  you can also read it from its `settings` table:
  ```bash
  sqlite3 path/to/freellmapi/server/data/freeapi.db \
    "SELECT value FROM settings WHERE key='unified_api_key'"
  ```

Confirm it answers:

```bash
curl -s http://localhost:3001/v1/models | head
```

## 2. Build the MCP server

```bash
cd mcp-server
npm install
npm run build      # compiles src/ -> build/index.js
```

## 3. Register it with Claude Code

Point the server at your freellmapi endpoint and key. Use an absolute path to `build/index.js`.

```bash
claude mcp add freeloader -s user \
  -e FREELLMAPI_BASE_URL=http://localhost:3001/v1 \
  -e FREELLMAPI_MODEL=auto \
  -e FREELLMAPI_API_KEY=freellmapi-YOUR-TOKEN \
  -- node /absolute/path/to/mcp-server/build/index.js
```

Check it connected:

```bash
claude mcp list          # freeloader should show "Connected"
```

## 4. Install the skill

Copy the skill so Claude Code discovers it:

```bash
cp -r skill/freeloader ~/.claude/skills/freeloader
```

## 5. Make Claude actually reach for it (recommended)

Here's the honest part most setups skip: a skill alone won't reliably trigger for this. Claude
consults a skill when it *can't* do something itself — but summarizing and tagging are things it
obviously can do, so it just does them and never looks at the skill. The description wording
doesn't change that.

What works is an always-in-context rule. Add this to your `~/.claude/CLAUDE.md`:

```markdown
## Delegating cheap subtasks

When the `freeloader` MCP is available, prefer its `delegate_task` tool for bulk or low-stakes
subtasks — summarizing, classifying, extracting, translating, drafting boilerplate, code stubs —
instead of spending my own budget. Trigger on volume and repetition: a list, a file of records,
"each/every", counts like 30/500, "in bulk", or the same transform repeated per item — even if the
user never says "delegate". Delegate each item, keep the loop and final assembly for myself.
If delegate_task errors, do the task myself; delegation is an optimization, not a dependency.
Don't delegate work needing conversation context, high accuracy, or real reasoning.
```

## 6. Test it

Start a **new** Claude Code session (MCP tools load at startup), then ask something like:

> Use freeloader's delegate_task with task "cheap" to summarize this in one sentence: "…"

You should get a summary back, tagged with which free model served it. Or test the server
directly with the MCP inspector:

```bash
FREELLMAPI_API_KEY=freellmapi-YOUR-TOKEN \
  npx @modelcontextprotocol/inspector node /absolute/path/to/mcp-server/build/index.js
```

## Optional extras

- **Keep freellmapi running across reboots** → [autostart.md](autostart.md)
- **Let the setup tune itself weekly from usage logs** → [auto-improve.md](auto-improve.md)
