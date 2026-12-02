/**
 * MCP Streamable HTTP Client Demo
 *
 * Connects to the MCP server over HTTP instead of stdio.
 * Shows:
 * - Streamable HTTP transport (POST /mcp for requests, GET /mcp for SSE)
 * - REST-to-MCP bridge tools discovered dynamically
 * - Latency comparison: bridged REST calls vs direct MCP tool calls
 * - Same elicitation + dynamic tool mutation patterns as the stdio demo
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  ElicitRequestSchema,
  ToolListChangedNotificationSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { startHttpMcpServer, HTTP_PORT } from "./serverHttp.js";
import { mintToken } from "../security/authPolicy.js";

const c = {
  cyan:    (s: string) => `\x1b[36m${s}\x1b[0m`,
  yellow:  (s: string) => `\x1b[33m${s}\x1b[0m`,
  green:   (s: string) => `\x1b[32m${s}\x1b[0m`,
  red:     (s: string) => `\x1b[31m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
  dim:     (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold:    (s: string) => `\x1b[1m${s}\x1b[0m`,
};

function printSection(title: string) {
  console.log("\n" + "=".repeat(62));
  console.log(`  ${title}`);
  console.log("=".repeat(62));
}

function safeJsonParse<T>(text: string, label: string): T {
  try { return JSON.parse(text) as T; }
  catch { throw new Error(`Failed to parse ${label} response as JSON.`); }
}

function getToolText(result: unknown): string {
  const content = (result as { content: Array<{ text: string }> }).content;
  if (!Array.isArray(content) || content.length === 0) {
    throw new Error("Tool returned empty content array.");
  }
  return content[0].text;
}

// ── Start the HTTP MCP server in-process ──────────────────────────────────────

console.log("\n╔══════════════════════════════════════════════════════════════╗");
console.log("║          MCP STREAMABLE HTTP DEMO  (dual transport)         ║");
console.log("╚══════════════════════════════════════════════════════════════╝");
console.log(c.dim(`\n  Starting HTTP MCP server on http://127.0.0.1:${HTTP_PORT}/mcp...`));

const stopServer = await startHttpMcpServer();
// Give the server a moment to fully initialize
await new Promise((r) => setTimeout(r, 200));

// ── Connect MCP client over HTTP ──────────────────────────────────────────────

// Mint a short-lived demo token (sub=demo-client, scopes: tools:read + tools:remediate)
const demoToken = mintToken("demo-client", ["tools:read", "tools:remediate"], 300);

const transport = new StreamableHTTPClientTransport(
  new URL(`http://127.0.0.1:${HTTP_PORT}/mcp`),
  { requestInit: { headers: { Authorization: `Bearer ${demoToken}` } } }
);

const client = new Client(
  { name: "mcp-http-demo-client", version: "2.0.0" },
  {
    capabilities: {
      tools: {},
      resources: {},
      prompts: {},
      elicitation: { form: {} },
    },
  }
);

client.setRequestHandler(ElicitRequestSchema, async (request) => {
  const message = (request.params as Record<string, unknown>).message as string;
  console.log(c.red("\n  [ELICITATION via HTTP] Human-in-the-loop guardrail triggered!"));
  console.log(`  Message: ${message}`);
  console.log(c.green("  [DEMO] Auto-approving with incident ticket INC-HTTP-001\n"));

  // Extract the replay-protection nonce embedded in the message
  const nonceMatch = /Nonce: ([a-f0-9]{64})/.exec(message);
  const nonce = nonceMatch?.[1] ?? "";

  return {
    action: "accept",
    content: { confirmRestart: true, incidentTicket: "INC-HTTP-001", nonce },
  };
});

let newToolsAvailable = false;
client.setNotificationHandler(ToolListChangedNotificationSchema, async () => {
  console.log(c.magenta("  [HTTP] notifications/tools/list_changed received - re-fetching..."));
  newToolsAvailable = true;
});

await client.connect(transport);
console.log(c.green("  Connected over Streamable HTTP (JSON-RPC 2.0 / POST /mcp)\n"));

// ── Phase 1: Discover all capabilities ───────────────────────────────────────

printSection("Phase 1 - Runtime Discovery over HTTP");
const { tools } = await client.listTools();
console.log(`\n  ${tools.length} tools discovered at runtime (no hardcoded routes):\n`);

const bridgeTools: string[] = [];
const nativeTools: string[] = [];
for (const t of tools) {
  if (t.name.startsWith("bridge_")) {
    bridgeTools.push(t.name);
    console.log(`  ${c.yellow("B")} ${t.name}  ${c.dim("[REST Bridge]")}`);
  } else {
    nativeTools.push(t.name);
    console.log(`  ${c.cyan("T")} ${t.name}  ${c.dim("[Native MCP]")}`);
  }
  console.log(`    ${c.dim(t.description?.slice(0, 90) ?? "")}`);
}

// ── Phase 2: Native MCP tool vs REST bridge latency comparison ────────────────

printSection("Phase 2 - Native MCP vs REST Bridge Latency");
console.log(c.dim("\n  Same data, two paths: direct MCP tool vs auto-bridged REST endpoint\n"));

const t1 = Date.now();
const mcpResult = await client.callTool({
  name: "get_tenant_status",
  arguments: { tenantId: "tenant-002" },
});
const mcpMs = Date.now() - t1;

const t2 = Date.now();
const bridgeResult = await client.callTool({
  name: "bridge_get_tenants",
  arguments: {},
});
const bridgeMs = Date.now() - t2;

console.log(`  MCP  get_tenant_status   : ${c.green(`${mcpMs}ms`)}`);
console.log(`  Bridge bridge_get_tenants: ${c.yellow(`${bridgeMs}ms`)} ${c.dim("(HTTP hop to REST server)")}`);
console.log(
  `\n  Bridge overhead: ~${bridgeMs - mcpMs}ms - REST-to-MCP auto-bridged with zero backend rewrites`
);

// ── Phase 3: Dynamic tool mutation + elicitation over HTTP ───────────────────

printSection("Phase 3 - Dynamic Tool Mutation + Elicitation over HTTP");
console.log(c.dim("\n  Calling get_tenant_status for tenant-001 (degraded server)...\n"));

const tenantResult = await client.callTool({
  name: "get_tenant_status",
  arguments: { tenantId: "tenant-001" },
});

type TenantPayload = {
  tenant: { name: string };
  servers: Array<{ id: string; status: string }>;
  degradedCount: number;
  note: string;
};

const td = safeJsonParse<TenantPayload>(getToolText(tenantResult), "get_tenant_status");
console.log(`  Tenant: ${c.bold(td.tenant.name)}`);
for (const s of td.servers) {
  const icon = s.status === "healthy" ? c.green("OK") : c.yellow("!!");
  console.log(`  [${icon}] ${s.id} - ${s.status}`);
}

await new Promise((r) => setTimeout(r, 50));

if (newToolsAvailable) {
  const { tools: updated } = await client.listTools();
  const remediateTool = updated.find((t) => t.name === "remediate_degraded_node");
  if (remediateTool) {
    console.log(c.magenta("\n  remediate_degraded_node now available - invoking with elicitation...\n"));

    const remediateResult = await client.callTool({
      name: "remediate_degraded_node",
      arguments: {
        serverId: "srv-002",
        reason: "Automated health check detected degraded state",
      },
    });

    type RemediatePayload = { outcome: string; message: string; incidentTicket?: string };
    const rd = safeJsonParse<RemediatePayload>(getToolText(remediateResult), "remediate");
    console.log(`  Outcome: ${c.green(rd.outcome)}`);
    console.log(`  ${rd.message}`);
    if (rd.incidentTicket) console.log(`  Ticket: ${rd.incidentTicket}`);
  }
}

// ── Phase 4: REST bridge tool call ────────────────────────────────────────────

printSection("Phase 4 - REST-to-MCP Bridge Tool Call");
console.log(c.dim("\n  Calling bridge_get_server_health via auto-bridge (fetches /api/server-health/srv-003)\n"));

const healthResult = await client.callTool({
  name: "bridge_get_server_health",
  arguments: { id: "srv-003" },
});

type HealthPayload = { server: { service: string; status: string; cpuPercent: number } };
const hd = safeJsonParse<HealthPayload>(getToolText(healthResult), "bridge_get_server_health");
console.log(`  ${hd.server.service} -> ${hd.server.status}  CPU: ${hd.server.cpuPercent}%`);
console.log(c.dim("  (This data was fetched from http://127.0.0.1:3001/api/server-health/srv-003 by the bridge)"));

// ── Summary ───────────────────────────────────────────────────────────────────

printSection("Summary - HTTP Transport");
console.log(`
  ${c.green("OK")} Streamable HTTP transport (POST /mcp + GET /mcp for SSE)
  ${c.green("OK")} REST-to-MCP bridge: ${bridgeTools.length} legacy endpoints auto-registered as tools
  ${c.green("OK")} Dynamic tool mutation over HTTP (same as stdio)
  ${c.green("OK")} Human-in-the-loop elicitation over HTTP transport
  ${c.green("OK")} Latency comparison: MCP ${mcpMs}ms vs Bridge ${bridgeMs}ms
`);

await client.close();
await stopServer();
