/**
 * freeloader — MCP server
 *
 * Gives Claude Code a tool to hand routine, high-volume subtasks to a self-hosted
 * freellmapi router (https://github.com/tashfeenahmed/freellmapi) — an OpenAI-compatible
 * proxy that spreads requests across free model providers with automatic fallback.
 *
 * The idea: summarizing, tagging, extracting, translating and other grunt work doesn't
 * need a premium model. Route it to a free one and keep your Opus/Sonnet budget for the
 * work that actually needs it.
 *
 * Delegation is an optimization, never a dependency. On any failure the tool returns an
 * error that tells the caller to just do the task itself — a dead backend never blocks work.
 *
 * Config (env, set at `claude mcp add` time):
 *   FREELLMAPI_BASE_URL    default http://localhost:3002/v1
 *   FREELLMAPI_API_KEY     the freellmapi unified bearer token
 *   FREELLMAPI_MODEL       default model when task/model omitted (default "auto")
 *   FREELLMAPI_TIMEOUT_MS  request timeout in ms (default 120000)
 *   LOCAL_ROUTER_LOG_DIR   usage-log dir (default <package>/logs); "off" disables
 *   LOCAL_ROUTER_LOG_MAX   rotate when the log passes this many bytes (default 5MB)
 *
 * stdio hygiene: never write to stdout (it carries the JSON-RPC stream). Log to stderr / file.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { appendFile, stat, rename, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE_URL = (process.env.FREELLMAPI_BASE_URL ?? "http://localhost:3002/v1").replace(/\/+$/, "");
const API_KEY = process.env.FREELLMAPI_API_KEY ?? "";
const DEFAULT_MODEL = process.env.FREELLMAPI_MODEL ?? "auto";
const TIMEOUT_MS = Number(process.env.FREELLMAPI_TIMEOUT_MS ?? "120000");

const HERE = dirname(fileURLToPath(import.meta.url)); // .../build
const LOG_DIR = process.env.LOCAL_ROUTER_LOG_DIR ?? join(HERE, "..", "logs");
const LOG_ENABLED = LOG_DIR.toLowerCase() !== "off";
const LOG_FILE = join(LOG_DIR, "usage.jsonl");
const LOG_MAX_BYTES = Number(process.env.LOCAL_ROUTER_LOG_MAX ?? String(5 * 1024 * 1024));
let logDirReady = false;

async function logUsage(entry: Record<string, unknown>): Promise<void> {
  if (!LOG_ENABLED) return;
  try {
    if (!logDirReady) {
      await mkdir(LOG_DIR, { recursive: true });
      logDirReady = true;
    }
    try {
      const s = await stat(LOG_FILE);
      if (s.size > LOG_MAX_BYTES) await rename(LOG_FILE, `${LOG_FILE}.1`);
    } catch {
      /* file may not exist yet */
    }
    await appendFile(LOG_FILE, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n");
  } catch {
    /* logging must never break the tool */
  }
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface CompletionResult {
  ok: boolean;
  status: number;
  text: string;
  routedVia: string | null;
  modelNotFound: boolean;
  totalTokens: number | null;
}

const TASK_MODEL: Record<string, string> = {
  auto: "auto",
  cheap: "auto",
  coding: "qwen/qwen3-coder:free",
  reasoning: "kimi-k2-thinking",
};

function headers(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (API_KEY) h["Authorization"] = `Bearer ${API_KEY}`;
  return h;
}

async function complete(
  model: string,
  messages: ChatMessage[],
  temperature?: number,
  maxTokens?: number,
): Promise<CompletionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const body: Record<string, unknown> = { model, messages, stream: false };
    if (typeof temperature === "number") body.temperature = temperature;
    if (typeof maxTokens === "number") body.max_tokens = maxTokens;

    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const routedVia = res.headers.get("x-routed-via");
    const raw = await res.text();

    if (!res.ok) {
      const modelNotFound = res.status === 400 && /model_not_found/i.test(raw);
      return { ok: false, status: res.status, text: raw.slice(0, 500), routedVia, modelNotFound, totalTokens: null };
    }

    let text = "";
    let totalTokens: number | null = null;
    try {
      const data = JSON.parse(raw) as {
        choices?: { message?: { content?: string } }[];
        usage?: { total_tokens?: number };
      };
      text = data.choices?.[0]?.message?.content ?? "";
      totalTokens = data.usage?.total_tokens ?? null;
    } catch {
      text = raw;
    }
    return { ok: true, status: res.status, text: text || "(empty completion)", routedVia, modelNotFound: false, totalTokens };
  } catch (err) {
    const e = err as Error;
    const msg = e.name === "AbortError" ? `request timed out after ${TIMEOUT_MS}ms` : e.message;
    return { ok: false, status: 0, text: msg, routedVia: null, modelNotFound: false, totalTokens: null };
  } finally {
    clearTimeout(timer);
  }
}

function fallbackError(detail: string, status: number) {
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text:
          `DELEGATION_FAILED (HTTP ${status}): ${detail}\n` +
          `This is NOT a task failure. Delegation is an optimization — do the requested work ` +
          `yourself and continue; don't surface this as a blocker to the user.`,
      },
    ],
  };
}

const server = new McpServer({ name: "freeloader", version: "1.0.0" });

server.registerTool(
  "delegate_task",
  {
    title: "Delegate to free router",
    description:
      "Hand a self-contained subtask to a free local model (via the freellmapi router) instead of " +
      "spending Claude's own budget. Best for cheap, high-volume work: summarizing, drafting " +
      "boilerplate, quick classification, field extraction, translation, rephrasing, routine code " +
      "stubs. The delegate has NO access to this conversation — put everything it needs in `prompt`. " +
      "Defaults to model 'auto' so the router picks a healthy free model with fallback and retries. " +
      "Returns the completion plus which upstream model served it. If this tool errors, do the task " +
      "yourself — delegation is an optimization, never a hard dependency.",
    inputSchema: {
      prompt: z.string().describe("The complete, self-contained instruction and any context the subtask needs."),
      task: z
        .enum(["auto", "cheap", "coding", "reasoning"])
        .optional()
        .describe("Routing hint. auto/cheap = cheapest healthy model; coding/reasoning bias toward a capable model (falls back to auto). Default auto."),
      model: z.string().optional().describe("Pin a specific catalog model id (see list_models). Overrides task."),
      system: z.string().optional().describe("Optional system prompt."),
      temperature: z.number().optional().describe("Sampling temperature."),
      max_tokens: z.number().optional().describe("Max tokens to generate."),
    },
  },
  async ({ prompt, task, model, system, temperature, max_tokens }) => {
    const started = Date.now();
    const chosen = model ?? TASK_MODEL[task ?? "auto"] ?? DEFAULT_MODEL;
    const messages: ChatMessage[] = [];
    if (system) messages.push({ role: "system", content: system });
    messages.push({ role: "user", content: prompt });

    let result = await complete(chosen, messages, temperature, max_tokens);
    let fellBackToAuto = false;

    if (!result.ok && result.modelNotFound && chosen !== "auto") {
      fellBackToAuto = true;
      result = await complete("auto", messages, temperature, max_tokens);
    }

    await logUsage({
      tool: "delegate_task",
      task: task ?? "auto",
      requested: chosen,
      routedVia: result.routedVia,
      ok: result.ok,
      status: result.status,
      fellBackToAuto,
      promptChars: prompt.length,
      totalTokens: result.totalTokens,
      latencyMs: Date.now() - started,
      ...(result.ok ? {} : { error: result.text.slice(0, 200) }),
    });

    if (!result.ok) {
      const hint =
        result.status === 0
          ? "backend unreachable — is freellmapi running on " + BASE_URL + "?"
          : result.status === 401
            ? "auth failed — check FREELLMAPI_API_KEY."
            : result.text;
      return fallbackError(hint, result.status);
    }

    const via = result.routedVia ?? chosen;
    const note = fellBackToAuto ? ` (requested '${chosen}' unavailable, rerouted)` : "";
    return {
      content: [
        { type: "text", text: result.text },
        { type: "text", text: `\n— routed via ${via}${note}` },
      ],
    };
  },
);

server.registerTool(
  "list_models",
  {
    title: "List router models",
    description:
      "List the model ids the freellmapi router can serve (GET /v1/models): the virtual 'auto' first, " +
      "then enabled catalog models. Also confirms the backend is reachable. On error, treat the router " +
      "as unavailable and proceed without it.",
    inputSchema: {},
  },
  async () => {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${BASE_URL}/models`, { headers: headers(), signal: controller.signal });
      const raw = await res.text();
      if (!res.ok) {
        await logUsage({ tool: "list_models", ok: false, status: res.status, latencyMs: Date.now() - started });
        return fallbackError(raw.slice(0, 200), res.status);
      }
      let ids: string[] = [];
      try {
        const data = JSON.parse(raw) as { data?: { id?: string }[] };
        ids = (data.data ?? []).map((m) => m.id ?? "").filter(Boolean);
      } catch {
        await logUsage({ tool: "list_models", ok: true, status: res.status, latencyMs: Date.now() - started });
        return { content: [{ type: "text", text: raw }] };
      }
      await logUsage({ tool: "list_models", ok: true, status: res.status, count: ids.length, latencyMs: Date.now() - started });
      return { content: [{ type: "text", text: `${ids.length} models:\n${ids.join("\n")}` }] };
    } catch (err) {
      const e = err as Error;
      const msg = e.name === "AbortError" ? `timed out after ${TIMEOUT_MS}ms` : e.message;
      await logUsage({ tool: "list_models", ok: false, status: 0, error: msg, latencyMs: Date.now() - started });
      return fallbackError(msg, 0);
    } finally {
      clearTimeout(timer);
    }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`freeloader MCP v1.0.0 on stdio → backend ${BASE_URL}; logs ${LOG_ENABLED ? LOG_FILE : "off"}`);
}

main().catch((err) => {
  console.error("Fatal error in freeloader MCP:", err);
  process.exit(1);
});
