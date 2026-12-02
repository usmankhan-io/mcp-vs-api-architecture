/**
 * MCP Server
 *
 * Exposes the same SaaS operations as the REST API but via the Model Context
 * Protocol over stdio. Any MCP-compatible host (Claude Desktop, an AI agent,
 * or our own client.ts) can connect and discover every capability at runtime
 * without reading a single line of documentation.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  tenants,
  serverHealth,
  invoices,
} from "../data/mockStore.js";

const server = new McpServer({
  name: "mcp-vs-api-demo",
  version: "1.0.0",
});

// ── Tools ─────────────────────────────────────────────────────────────────────

server.tool(
  "get_tenant_status",
  "Returns the current status, plan, and region for a SaaS tenant.",
  {
    tenantId: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,32}$/, "Must be alphanumeric with hyphens, max 32 chars")
      .describe("The unique tenant identifier, e.g. tenant-001"),
  },
  async ({ tenantId }) => {
    const tenant = tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      return {
        content: [{ type: "text", text: `Tenant '${tenantId}' not found.` }],
        isError: true,
      };
    }
    const health = serverHealth.filter((s) => s.tenantId === tenantId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ tenant, servers: health }, null, 2),
        },
      ],
    };
  }
);

server.tool(
  "restart_service_container",
  "Simulates restarting a degraded or down service container for a tenant.",
  {
    serverId: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,32}$/, "Must be alphanumeric with hyphens, max 32 chars")
      .describe("The server/container id, e.g. srv-002"),
  },
  async ({ serverId }) => {
    const record = serverHealth.find((s) => s.id === serverId);
    if (!record) {
      return {
        content: [{ type: "text", text: `Server '${serverId}' not found.` }],
        isError: true,
      };
    }
    const previousStatus = record.status;
    // Simulate restart — mutate in-memory state
    record.status = "healthy";
    record.cpuPercent = Math.floor(Math.random() * 25) + 5;
    record.memoryPercent = Math.floor(Math.random() * 30) + 20;
    record.lastChecked = new Date().toISOString();
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              message: `Container ${serverId} restarted successfully.`,
              previousStatus,
              currentStatus: record.status,
              server: record,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  "list_unpaid_invoices",
  "Lists all unpaid and overdue invoices. Optionally filter by a specific tenant.",
  {
    tenantId: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,32}$/, "Must be alphanumeric with hyphens, max 32 chars")
      .optional()
      .describe("Optional tenant id to filter results"),
  },
  async ({ tenantId }) => {
    let result = invoices.filter((i) => i.status !== "paid");
    if (tenantId) {
      result = result.filter((i) => i.tenantId === tenantId);
    }
    const totalUsd = result.reduce((sum, i) => sum + i.amountUsd, 0);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ invoices: result, count: result.length, totalUsd }, null, 2),
        },
      ],
    };
  }
);

// ── Resources ─────────────────────────────────────────────────────────────────

server.resource(
  "architecture-notes",
  "system://architecture-notes",
  {
    description: "Live system metadata and architecture notes for this demo",
    mimeType: "application/json",
  },
  async () => {
    return {
      contents: [
        {
          uri: "system://architecture-notes",
          mimeType: "application/json",
          text: JSON.stringify(
            {
              demoName: "mcp-vs-api-demo",
              serverVersion: "1.0.0",
              transport: "stdio",
              protocol: "MCP / JSON-RPC 2.0",
              tenantCount: tenants.length,
              serverCount: serverHealth.length,
              invoiceCount: invoices.length,
              activeTools: [
                "get_tenant_status",
                "restart_service_container",
                "list_unpaid_invoices",
              ],
              note:
                "This resource is read live at runtime — no hardcoded client routes required.",
              timestamp: new Date().toISOString(),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// ── Prompts ───────────────────────────────────────────────────────────────────

server.prompt(
  "diagnose_tenant_issue",
  "A reusable prompt template that instructs an AI agent to diagnose a tenant issue using the available tools.",
  {
    tenantId: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,32}$/, "Must be alphanumeric with hyphens, max 32 chars")
      .describe("The tenant id to diagnose"),
    symptom: z
      .string()
      .max(500, "Symptom description must be 500 characters or fewer")
      .describe("One-line description of the observed symptom"),
  },
  ({ tenantId, symptom }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: [
            `You are an expert SaaS platform engineer.`,
            ``,
            `Tenant: ${tenantId}`,
            `Symptom reported: ${symptom}`,
            ``,
            `Use the available tools in this order:`,
            `1. Call get_tenant_status with tenantId="${tenantId}" to understand the tenant's current state.`,
            `2. If any server shows status "degraded" or "down", call restart_service_container for that server.`,
            `3. Call list_unpaid_invoices with tenantId="${tenantId}" to check for billing issues.`,
            `4. Summarise your findings and recommended next steps in plain English.`,
          ].join("\n"),
        },
      },
    ],
  })
);

// ── Start ─────────────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
