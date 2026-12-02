/**
 * MCP stdio Client - Advanced Demo
 *
 * Demonstrates:
 * - Runtime tool/resource/prompt discovery (zero hardcoded routes)
 * - Handling notifications/tools/list_changed (dynamic tool mutation)
 * - Human-in-the-loop elicitation response (auto-approves for demo)
 * - Color-coded JSON-RPC 2.0 wire trace
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  ElicitRequestSchema,
  ToolListChangedNotificationSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── ANSI color helpers ────────────────────────────────────────────────────────

const c = {
  cyan:   (s: string) => `\x1b[36m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  green:  (s: string) => `\x1b[32m${s}\x1b[0m`,
  red:    (s: string) => `\x1b[31m${s}\x1b[0m`,
  magenta:(s: string) => `\x1b[35m${s}\x1b[0m`,
  dim:    (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold:   (s: string) => `\x1b[1m${s}\x1b[0m`,
};

function trace(direction: "SEND" | "RECV" | "NOTIF" | "ELICIT", label: string, payload: unknown) {
  const arrow = direction === "SEND"   ? c.cyan(">>")
              : direction === "RECV"   ? c.yellow("<<")
              : direction === "NOTIF"  ? c.magenta("!!")
              :                          c.red("??");
  const tag = `[${direction}][${label}]`;
  const json = JSON.stringify(payload, null, 2)
    .split("\n")
    .map((l, i) => (i === 0 ? "" : "         ") + l)
    .join("\n");
  console.log(`  ${arrow} ${c.dim(tag)} ${json}`);
}

function printSection(title: string) {
  console.log("\n" + "=".repeat(62));
  console.log(`  ${title}`);
  console.log("=".repeat(62));
}

// ── Wire-tracing transport wrapper ────────────────────────────────────────────

type MsgHandler = (msg: unknown) => void;

function withTrace(transport: StdioClientTransport): StdioClientTransport {
  return new Proxy(transport, {
    set(target, prop, value) {
      if (prop === "onmessage" && typeof value === "function") {
        (target as unknown as Record<string, unknown>)[prop] = (msg: unknown) => {
          const m = msg as Record<string, unknown>;
          if ("method" in m && String(m.method).startsWith("notifications/")) {
            trace("NOTIF", String(m.method), m);
          } else {
            trace("RECV", `id:${m.id ?? "-"}`, m);
          }
          (value as MsgHandler)(msg);
        };
        return true;
      }
      (target as unknown as Record<string, unknown>)[prop as string] = value;
      return true;
    },
    get(target, prop) {
      if (prop === "send") {
        return async (msg: unknown) => {
          trace("SEND", `id:${(msg as Record<string, unknown>).id ?? "-"}`, msg);
          return (target.send as (m: unknown) => Promise<void>)(msg);
        };
      }
      const v = (target as unknown as Record<string, unknown>)[prop as string];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function safeJsonParse<T>(text: string, label: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Failed to parse ${label} response as JSON.`);
  }
}

function getToolText(result: unknown): string {
  const content = (result as { content: Array<{ text: string }> }).content;
  if (!Array.isArray(content) || content.length === 0) {
    throw new Error("Tool returned empty content array.");
  }
  return content[0].text;
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

const innerTransport = new StdioClientTransport({
  command: "npx",
  args: ["tsx", join(__dirname, "serverStdio.ts")],
});

const transport = withTrace(innerTransport);

const client = new Client(
  { name: "mcp-demo-client", version: "2.0.0" },
  {
    capabilities: {
      tools: {},
      resources: {},
      prompts: {},
      elicitation: { form: {} },  // declare form elicitation support
    },
  }
);

// PATTERN 2: Register the elicitation handler before connecting.
// When the server calls elicitInput(), the client receives an
// elicitation/create request and this handler responds.
// In a real app this would render a UI form; here we auto-approve for the demo.
client.setRequestHandler(ElicitRequestSchema, async (request) => {
  const params = request.params as Record<string, unknown>;
  const message = params.message as string;
  trace("ELICIT", "elicitation/create", {
    message,
    schema: params.requestedSchema,
  });
  console.log(
    c.red("\n  [ELICITATION] Human-in-the-loop guardrail triggered!")
  );
  console.log(
    "  Operator confirmation required before destructive operation."
  );
  console.log(c.green("  [DEMO] Auto-approving with incident ticket INC-2024-042\n"));

  // Extract the replay-protection nonce embedded in the message
  const nonceMatch = /Nonce: ([a-f0-9]{64})/.exec(message);
  const nonce = nonceMatch?.[1] ?? "";

  return {
    action: "accept",
    content: {
      confirmRestart: true,
      incidentTicket: "INC-2024-042",
      nonce,
    },
  };
});

// PATTERN 1: Register the tool-list-changed notification handler.
// When the server dynamically registers a new tool at runtime, it sends
// notifications/tools/list_changed. This client re-fetches the tool list
// to discover the new capability without reconnecting.
let newToolsAvailable = false;
client.setNotificationHandler(
  ToolListChangedNotificationSchema,
  async () => {
    console.log(
      c.magenta(
        "\n  [DYNAMIC TOOL MUTATION] Server sent notifications/tools/list_changed!"
      )
    );
    console.log(
      "  Re-fetching tool list to discover new runtime-registered tools...\n"
    );
    newToolsAvailable = true;
  }
);

// ── Main demo ─────────────────────────────────────────────────────────────────

console.log("\n╔══════════════════════════════════════════════════════════════╗");
console.log("║          MCP ADVANCED DEMO  (stdio + wire trace)            ║");
console.log("╚══════════════════════════════════════════════════════════════╝");
console.log(c.dim("\n  Spawning MCP server via StdioClientTransport..."));

await client.connect(transport);
console.log(c.green("  Connected. Discovering capabilities..."));

// Phase 1: Discovery
printSection("Phase 1 - Runtime Discovery");
const { tools: initialTools } = await client.listTools();
console.log(`\n  Initial tools (${initialTools.length}):`);
for (const t of initialTools) {
  console.log(`  ${c.cyan("T")} ${t.name}`);
  console.log(`    ${c.dim(t.description ?? "")}`);
}
const { resources } = await client.listResources();
console.log(`\n  Resources (${resources.length}):`);
for (const r of resources) console.log(`  ${c.yellow("R")} ${r.name} <${r.uri}>`);

const { prompts } = await client.listPrompts();
console.log(`\n  Prompts (${prompts.length}):`);
for (const p of prompts) console.log(`  ${c.magenta("P")} ${p.name}`);

// Phase 2: get_tenant_status -> triggers dynamic tool mutation
printSection("Phase 2 - Tool Invocation + Dynamic Tool Mutation");
console.log(
  c.dim("\n  Calling get_tenant_status for tenant-001 (has a degraded server)...\n")
);

const tenantStart = Date.now();
const tenantResult = await client.callTool({
  name: "get_tenant_status",
  arguments: { tenantId: "tenant-001" },
});
const tenantMs = Date.now() - tenantStart;

type TenantPayload = {
  tenant: { name: string; id: string; plan: string; status: string; region: string };
  servers: Array<{ id: string; service: string; status: string; cpuPercent: number }>;
  degradedCount: number;
  note: string;
  remediationToolRegistered: boolean;
};

const td = safeJsonParse<TenantPayload>(getToolText(tenantResult), "get_tenant_status");
console.log(`  Tenant: ${c.bold(td.tenant.name)} (${td.tenant.id})`);
console.log(`  Plan: ${td.tenant.plan}  |  Status: ${td.tenant.status}  |  ${c.dim(`${tenantMs}ms`)}`);
console.log(`\n  Servers:`);
for (const s of td.servers) {
  const icon = s.status === "healthy" ? c.green("OK") : s.status === "degraded" ? c.yellow("!!") : c.red("XX");
  console.log(`    [${icon}] ${s.id} ${s.service} - ${s.status}  CPU: ${s.cpuPercent}%`);
}
console.log(`\n  ${c.yellow(td.note)}`);

// Wait a tick for the notification handler to fire
await new Promise((r) => setTimeout(r, 50));

if (newToolsAvailable) {
  const { tools: updatedTools } = await client.listTools();
  console.log(`\n  Updated tool list (${updatedTools.length} tools):`);
  for (const t of updatedTools) {
    const isNew = !initialTools.find((i) => i.name === t.name);
    const marker = isNew ? c.red(" [NEW - registered at runtime]") : "";
    console.log(`  ${c.cyan("T")} ${t.name}${marker}`);
  }
}

// Phase 3: Elicitation guardrail via remediate_degraded_node
printSection("Phase 3 - Elicitation Guardrail (Human-in-the-Loop)");
console.log(c.dim("\n  Calling remediate_degraded_node for srv-002..."));
console.log(c.dim("  Server will pause and elicit operator confirmation.\n"));

const remediateStart = Date.now();
const remediateResult = await client.callTool({
  name: "remediate_degraded_node",
  arguments: {
    serverId: "srv-002",
    reason: "High CPU detected during tenant health check",
  },
});
const remediateMs = Date.now() - remediateStart;

type RemediatePayload = {
  outcome: string;
  message: string;
  previousStatus?: string;
  currentStatus?: string;
  incidentTicket?: string;
  server?: { cpuPercent: number; memoryPercent: number };
};

const rd = safeJsonParse<RemediatePayload>(getToolText(remediateResult), "remediate_degraded_node");
console.log(`  Outcome: ${c.green(rd.outcome)}`);
console.log(`  ${rd.message}`);
if (rd.previousStatus) {
  console.log(`  ${rd.previousStatus} -> ${c.green(rd.currentStatus ?? "")}`);
  console.log(`  Ticket: ${rd.incidentTicket}  |  ${c.dim(`${remediateMs}ms (includes elicitation RTT)`)}`);
}

// Phase 4: list_unpaid_invoices
printSection("Phase 4 - list_unpaid_invoices");
const invStart = Date.now();
const invResult = await client.callTool({ name: "list_unpaid_invoices", arguments: {} });
const invMs = Date.now() - invStart;

type InvoicePayload = {
  invoices: Array<{ id: string; description: string; amountUsd: number; status: string }>;
  count: number;
  totalUsd: number;
};

const id2 = safeJsonParse<InvoicePayload>(getToolText(invResult), "list_unpaid_invoices");
console.log(`\n  ${id2.count} invoices  |  Total: $${id2.totalUsd.toLocaleString()}  |  ${c.dim(`${invMs}ms`)}`);
for (const inv of id2.invoices) {
  const icon = inv.status === "overdue" ? c.red("OVERDUE") : c.yellow("UNPAID");
  console.log(`  [${icon}] ${inv.id}  ${inv.description}  $${inv.amountUsd}`);
}

// Phase 5: Read resource
printSection("Phase 5 - Read Resource: system://architecture-notes");
const archResult = await client.readResource({ uri: "system://architecture-notes" });
const arch = safeJsonParse<{ protocol: string; transport: string; patterns: string[] }>(
  (archResult.contents[0] as { text: string }).text,
  "architecture-notes"
);
console.log(`\n  Protocol:  ${arch.protocol}`);
console.log(`  Transport: ${arch.transport}`);
console.log(`  Patterns:  ${arch.patterns.join(", ")}`);

// Summary
printSection("Summary");
console.log(`
  ${c.green("OK")} Zero hardcoded routes - all capabilities discovered at runtime
  ${c.green("OK")} Dynamic tool mutation - remediate tool registered mid-session
  ${c.green("OK")} Human-in-the-loop - elicitation paused execution for approval
  ${c.green("OK")} Self-describing schemas - Zod-validated input contracts
  ${c.green("OK")} JSON-RPC 2.0 wire trace printed above for every message
`);

await client.close();
