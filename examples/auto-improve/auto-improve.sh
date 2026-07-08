#!/bin/bash
# Optional weekly self-tuning for freeloader (see docs/auto-improve.md).
# Runs a headless `claude -p` that reviews usage logs and makes small, git-tracked tweaks.
# Safe to run by hand. Edit CLAUDE / SKILL_DIR below if your paths differ.

export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

ROOT="$(cd "$(dirname "$0")" && pwd)"          # this freeloader checkout
CLAUDE="$(command -v claude)"
LOG="$ROOT/mcp-server/logs/auto-improve.log"
LASTRUN="$ROOT/.auto-improve-lastrun"
PROMPT_FILE="$ROOT/auto-improve-prompt.md"

mkdir -p "$ROOT/mcp-server/logs"
cd "$ROOT" || exit 1

# Prompt goes via STDIN so nothing greedily consumes it. No TTY here to approve tool use, so
# permissions are skipped; safety rests on git (every change committed & revertible), the
# 20-call gate in the prompt, and the scoped prompt itself.
OUT="$("$CLAUDE" -p --output-format text --dangerously-skip-permissions < "$PROMPT_FILE" 2>&1)"
STATUS=$?

{
  echo ""
  echo "=== RUN $(date -u +%Y-%m-%dT%H:%M:%SZ) (exit $STATUS) ==="
  echo "$OUT"
} >> "$LOG"

# Advance the scoping stamp only on a clean run.
if [ "$STATUS" -eq 0 ]; then date -u +%Y-%m-%dT%H:%M:%SZ > "$LASTRUN"; fi

# Keep the log bounded.
if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 5242880 ]; then mv "$LOG" "$LOG.1"; fi
