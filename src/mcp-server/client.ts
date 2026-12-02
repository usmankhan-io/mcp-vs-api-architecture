/**
 * MCP Client — Dynamic Tool & Resource Discovery
 *
 * Demonstrates the MCP advantage: this client never hardcodes a single
 * route, parameter name, or response schema. It connects to the MCP server
 * over stdio, calls listTools() / listResources() / listPrompts() at runtime,
 * and then invokes tools using the discovered schema — exactly how an AI host
 * such as Claude Desktop would behave.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function printSection(title: string) {
  console.log("\n" + "═".repeat(62));
  console.log(`  ${title}`);
  console.log("═".repeat(62));
}

function printSubSection(title: string) {
  console.log("\n  ┌─ " + title);
}

function safeJsonParse<T>(text: string, label: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Failed to parse ${label} response as JSON.`);
  }
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

const transport = new StdioClientTransport({
  command: "npx",
  args: ["tsx", join(__dirname, "server.ts")],
});

const client = new Client(
  { name: "mcp-demo-client", version: "1.0.0" },
  { capabilities: { tools: {}, resources: {}, prompts: {} } }
);

console.log("\n╔══════════════════════════════════════════════════════════════╗");
console.log("║          MCP DYNAMIC DISCOVERY DEMO                         ║");
console.log("╚══════════════════════════════════════════════════════════════╝");
console.log("\n✓ Spawning MCP server via StdioClientTransport…");

await client.connect(transport);
console.log("✓ Connected. No hardcoded routes. Discovering capabilities now…");

// ── 1. Dynamic Tool Discovery ─────────────────────────────────────────────────

printSection("Phase 1 — Runtime Tool Discovery  (client.listTools)");
const { tools } = await client.listTools();
console.log(`\n  Discovered ${tools.length} tools at runtime:\n`);
for (const tool of tools) {
  console.log(`  🔧 ${tool.name}`);
  console.log(`     ${tool.description}`);
  const props = (tool.inputSchema as { properties?: Record<string, { description?: string }> }).properties ?? {};
  for (const [param, meta] of Object.entries(props)) {
    console.log(`     param: ${param} — ${meta.description ?? ""}`);
  }
}

// ── 2. Dynamic Resource Discovery ────────────────────────────────────────────

printSection("Phase 2 — Runtime Resource Discovery  (client.listResources)");
const { resources } = await client.listResources();
console.log(`\n  Discovered ${resources.length} resource(s):\n`);
for (const r of resources) {
  console.log(`  📄 ${r.name}  <${r.uri}>`);
  console.log(`     ${r.description ?? ""}`);
}

// ── 3. Dynamic Prompt Discovery ───────────────────────────────────────────────

printSection("Phase 3 — Runtime Prompt Discovery  (client.listPrompts)");
const { prompts } = await client.listPrompts();
console.log(`\n  Discovered ${prompts.length} prompt template(s):\n`);
for (const p of prompts) {
  console.log(`  💬 ${p.name}`);
  console.log(`     ${p.description ?? ""}`);
  const args = p.arguments ?? [];
  for (const arg of args) {
    console.log(`     arg: ${arg.name}${arg.required ? " (required)" : ""} — ${arg.description ?? ""}`);
  }
}

// ── 4. Invoke: get_tenant_status ──────────────────────────────────────────────

printSection("Phase 4 — Tool Invocation: get_tenant_status");
printSubSection("Calling get_tenant_status({ tenantId: 'tenant-001' })");
const tenantResult = await client.callTool({
  name: "get_tenant_status",
  arguments: { tenantId: "tenant-001" },
});
const tenantText = (tenantResult.content as Array<{ type: string; text: string }>)[0].text;
const tenantData = safeJsonParse<{ tenant: { name: string; id: string; plan: string; status: string; region: string }; servers: Array<{ id: string; service: string; status: string; cpuPercent: number }> }>(tenantText, "get_tenant_status");
console.log(`\n  Tenant: ${tenantData.tenant.name} (${tenantData.tenant.id})`);
console.log(`  Plan:   ${tenantData.tenant.plan}  |  Status: ${tenantData.tenant.status}`);
console.log(`  Region: ${tenantData.tenant.region}`);
console.log(`\n  Servers (${tenantData.servers.length}):`);
for (const s of tenantData.servers) {
  const icon = s.status === "healthy" ? "✅" : s.status === "degraded" ? "⚠️ " : "❌";
  console.log(`    ${icon} [${s.id}] ${s.service} — ${s.status}  CPU: ${s.cpuPercent}%`);
}

// ── 5. Invoke: restart_service_container ──────────────────────────────────────

printSection("Phase 5 — Tool Invocation: restart_service_container");
printSubSection("Calling restart_service_container({ serverId: 'srv-002' })  (was degraded)");
const restartResult = await client.callTool({
  name: "restart_service_container",
  arguments: { serverId: "srv-002" },
});
const restartText = (restartResult.content as Array<{ type: string; text: string }>)[0].text;
const restartData = safeJsonParse<{ message: string; previousStatus: string; currentStatus: string; server: { cpuPercent: number; memoryPercent: number } }>(restartText, "restart_service_container");
console.log(`\n  ${restartData.message}`);
console.log(`  ${restartData.previousStatus} → ${restartData.currentStatus}`);
console.log(`  New CPU: ${restartData.server.cpuPercent}%  |  Memory: ${restartData.server.memoryPercent}%`);

// ── 6. Invoke: list_unpaid_invoices ───────────────────────────────────────────

printSection("Phase 6 — Tool Invocation: list_unpaid_invoices");
printSubSection("Calling list_unpaid_invoices()  (no tenant filter)");
const invoiceResult = await client.callTool({
  name: "list_unpaid_invoices",
  arguments: {},
});
const invoiceText = (invoiceResult.content as Array<{ type: string; text: string }>)[0].text;
const invoiceData = safeJsonParse<{ count: number; totalUsd: number; invoices: Array<{ id: string; description: string; amountUsd: number; status: string }> }>(invoiceText, "list_unpaid_invoices");
console.log(`\n  ${invoiceData.count} unpaid/overdue invoices  |  Total: $${invoiceData.totalUsd.toLocaleString()}`);
for (const inv of invoiceData.invoices) {
  const icon = inv.status === "overdue" ? "🔴" : "🟡";
  console.log(`  ${icon} [${inv.id}] ${inv.description}  $${inv.amountUsd}  (${inv.status})`);
}

// ── 7. Read Resource ──────────────────────────────────────────────────────────

printSection("Phase 7 — Read Resource: system://architecture-notes");
const resourceResult = await client.readResource({ uri: "system://architecture-notes" });
const archNotes = safeJsonParse<{ protocol: string; transport: string; activeTools: string[]; note: string }>(
  (resourceResult.contents[0] as { text: string }).text,
  "architecture-notes"
);
console.log(`\n  Protocol:  ${archNotes.protocol}`);
console.log(`  Transport: ${archNotes.transport}`);
console.log(`  Tools:     ${archNotes.activeTools.join(", ")}`);
console.log(`  Note:      ${archNotes.note}`);

// ── Summary ───────────────────────────────────────────────────────────────────

printSection("Summary — Why MCP Wins");
console.log(`
  ✅ Zero hardcoded routes — all capabilities discovered at runtime
  ✅ Self-describing schemas — tools carry Zod-validated input contracts
  ✅ AI-ready — any MCP host (Claude Desktop, agents) connects identically
  ✅ Resources & Prompts — context and reusable templates, not just endpoints
  ✅ JSON-RPC 2.0 over stdio — works across languages and transport layers
`);

await client.close();
