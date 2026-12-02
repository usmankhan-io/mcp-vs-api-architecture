/**
 * MCP Server - Production Advanced Demo
 *
 * Demonstrates four senior-level patterns:
 * 1. Dynamic runtime tool mutation with notifications/tools/list_changed
 * 2. Human-in-the-loop elicitation guardrail before destructive operations
 * 3. Standard tools: get_tenant_status, list_unpaid_invoices
 * 4. Resources and reusable prompt templates
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { tenants, serverHealth, invoices } from "../data/mockStore.js";

const ID_SCHEMA = z
  .string()
  .regex(/^[a-zA-Z0-9-]{1,32}$/, "Must be alphanumeric with hyphens, max 32 chars");

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-vs-api-demo",
    version: "2.0.0",
  });

  // Track whether the remediation tool has been registered this session
  let remediationRegistered = false;

  // ── Core read-only tools (registered at startup) ───────────────────────────

  server.tool(
    "get_tenant_status",
    "Returns current status, plan, region, and server health for a SaaS tenant. " +
      "Automatically registers the remediate_degraded_node tool and notifies the client " +
      "if any server is degraded or down (dynamic tool mutation demo).",
    {
      tenantId: ID_SCHEMA.describe("The unique tenant identifier, e.g. tenant-001"),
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
      const degraded = health.filter(
        (s) => s.status === "degraded" || s.status === "down"
      );

      // PATTERN 1: Dynamic runtime tool mutation
      // When the server detects a problem, it registers a new context-specific
      // remediation tool and the SDK automatically sends
      // notifications/tools/list_changed to all connected clients.
      if (degraded.length > 0 && !remediationRegistered) {
        remediationRegistered = true;
        registerRemediationTool(server);
        // The SDK calls sendToolListChanged() inside .tool() automatically.
        // Clients that handle ToolListChangedNotification re-fetch and discover
        // this new tool without reconnecting.
      }

      const payload = {
        tenant,
        servers: health,
        degradedCount: degraded.length,
        remediationToolRegistered: remediationRegistered,
        note:
          degraded.length > 0
            ? `${degraded.length} degraded server(s) found - remediate_degraded_node tool is now available.`
            : "All servers healthy.",
      };

      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  server.tool(
    "list_unpaid_invoices",
    "Lists all unpaid and overdue invoices. Optionally filter by a specific tenant.",
    {
      tenantId: ID_SCHEMA.optional().describe(
        "Optional tenant id to filter results"
      ),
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
            text: JSON.stringify(
              { invoices: result, count: result.length, totalUsd },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // ── Resource: live system metadata ─────────────────────────────────────────

  server.resource(
    "architecture-notes",
    "system://architecture-notes",
    {
      description: "Live system metadata and architecture notes for this demo",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "system://architecture-notes",
          mimeType: "application/json",
          text: JSON.stringify(
            {
              demoName: "mcp-vs-api-demo",
              serverVersion: "2.0.0",
              transport: "stdio or Streamable HTTP",
              protocol: "MCP / JSON-RPC 2.0",
              patterns: [
                "Dynamic runtime tool mutation",
                "Human-in-the-loop elicitation",
                "REST-to-MCP auto-bridge",
                "Dual transport (stdio + Streamable HTTP)",
              ],
              tenantCount: tenants.length,
              serverCount: serverHealth.length,
              invoiceCount: invoices.length,
              note: "This resource is read live at runtime - no hardcoded client routes required.",
              timestamp: new Date().toISOString(),
            },
            null,
            2
          ),
        },
      ],
    })
  );

  // ── Prompt: reusable diagnostic template ──────────────────────────────────

  server.prompt(
    "diagnose_tenant_issue",
    "Reusable prompt template that instructs an AI agent to diagnose a tenant issue using the available tools.",
    {
      tenantId: ID_SCHEMA.describe("The tenant id to diagnose"),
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
              "You are an expert SaaS platform engineer.",
              "",
              `Tenant: ${tenantId}`,
              `Symptom reported: ${symptom}`,
              "",
              "Use the available tools in this order:",
              `1. Call get_tenant_status with tenantId="${tenantId}" to understand the tenant's current state.`,
              "2. If a remediate_degraded_node tool becomes available after step 1, call it for each degraded server.",
              `3. Call list_unpaid_invoices with tenantId="${tenantId}" to check for billing issues.`,
              "4. Summarise your findings and recommended next steps in plain English.",
            ].join("\n"),
          },
        },
      ],
    })
  );

  return server;
}

// ── Dynamic tool registered at runtime when degraded nodes are detected ───────

function registerRemediationTool(server: McpServer): void {
  server.tool(
    "remediate_degraded_node",
    "PATTERN: Dynamic tool - registered at runtime when a degraded server is detected. " +
      "Restarts a degraded or down service container. " +
      "Uses MCP elicitation to require human operator confirmation before executing " +
      "the destructive restart operation (human-in-the-loop guardrail).",
    {
      serverId: ID_SCHEMA.describe("The server/container id to restart, e.g. srv-002"),
      reason: z
        .string()
        .max(300, "Reason must be 300 characters or fewer")
        .describe("Brief reason for the restart - logged in the audit trail"),
    },
    async ({ serverId, reason }) => {
      const record = serverHealth.find((s) => s.id === serverId);
      if (!record) {
        return {
          content: [{ type: "text", text: `Server '${serverId}' not found.` }],
          isError: true,
        };
      }

      if (record.status === "healthy") {
        return {
          content: [
            {
              type: "text",
              text: `Server ${serverId} is already healthy. No restart needed.`,
            },
          ],
        };
      }

      // PATTERN 2: Human-in-the-loop elicitation guardrail
      // The server pauses execution and requests structured confirmation from the
      // connected client before running the destructive mutation.
      try {
        const elicitResult = await (server as any).server.elicitInput({
          mode: "form",
          message:
            `Confirm restart of container ${serverId} (currently ${record.status}).\n` +
            `Reason: ${reason}\n` +
            "This operation will briefly interrupt the service.",
          requestedSchema: {
            type: "object",
            properties: {
              confirmRestart: {
                type: "boolean",
                title: "Confirm restart",
                description: "Set to true to approve the restart operation",
              },
              incidentTicket: {
                type: "string",
                title: "Incident ticket",
                description: "Tracking ticket reference, e.g. INC-2024-042",
                minLength: 3,
                maxLength: 50,
              },
            },
            required: ["confirmRestart", "incidentTicket"],
          },
        });

        const elicitContent = elicitResult.content as Record<string, unknown> | undefined;
        if (
          elicitResult.action === "cancel" ||
          !elicitContent?.confirmRestart
        ) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    outcome: "cancelled",
                    message: "Restart cancelled by operator via elicitation.",
                    serverId,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        const content = elicitResult.content as Record<string, unknown> | undefined;
        const ticket =
          typeof content?.incidentTicket === "string" ? content.incidentTicket : "UNKNOWN";
        const previousStatus = record.status;

        // Execute the restart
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
                  outcome: "success",
                  message: `Container ${serverId} restarted successfully.`,
                  previousStatus,
                  currentStatus: record.status,
                  incidentTicket: ticket,
                  server: record,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  outcome: "elicitation_unsupported",
                  message: `Elicitation not supported by this client: ${msg}`,
                  note: "In production, this tool would refuse to execute without human confirmation.",
                },
                null,
                2
              ),
            },
          ],
        };
      }
    }
  );
}
