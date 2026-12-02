/**
 * MCP Server - Production Advanced Demo
 *
 * Demonstrates four senior-level patterns:
 * 1. Dynamic runtime tool mutation with notifications/tools/list_changed
 * 2. Human-in-the-loop elicitation guardrail before destructive operations
 * 3. Standard tools: get_tenant_status, list_unpaid_invoices
 * 4. Resources and reusable prompt templates
 *
 * Security controls wired in:
 * - Tool definition integrity pinning (SHA-256)
 * - Input sanitization + prompt injection defence
 * - Elicitation replay-protection nonces
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { tenants, serverHealth, invoices } from "../data/mockStore.js";
import { pinTool, verifyTool, getDefinition, ToolIntegrityViolationError } from "../security/toolPinning.js";
import { sanitizeString, scanForPromptInjection, ValidationError } from "../security/sanitizer.js";
import { generateNonce, consumeNonce } from "../security/elicitationNonce.js";

const ID_SCHEMA = z
  .string()
  .regex(/^[a-zA-Z0-9-]{1,32}$/, "Must be alphanumeric with hyphens, max 32 chars");

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-vs-api-demo",
    version: "2.0.0",
  });

  let remediationRegistered = false;

  // ── Core read-only tools (registered at startup) ───────────────────────────

  const getTenantName = "get_tenant_status";
  const getTenantDesc =
    "Returns current status, plan, region, and server health for a SaaS tenant. " +
    "Automatically registers the remediate_degraded_node tool and notifies the client " +
    "if any server is degraded or down (dynamic tool mutation demo).";
  const getTenantSchema = {
    tenantId: ID_SCHEMA.describe("The unique tenant identifier, e.g. tenant-001"),
  };

  server.tool(getTenantName, getTenantDesc, getTenantSchema, async ({ tenantId }) => {
    // Integrity check: verify this tool's definition hasn't been tampered with
    const def = getDefinition(getTenantName);
    if (def) {
      try {
        verifyTool(def);
      } catch (err) {
        if (err instanceof ToolIntegrityViolationError) {
          return { content: [{ type: "text", text: `Security: ${err.message}` }], isError: true };
        }
      }
    }

    // Input sanitization
    let safeId: string;
    try {
      safeId = sanitizeString(tenantId);
      scanForPromptInjection(safeId);
    } catch (err) {
      const msg = err instanceof ValidationError ? err.message : "Input rejected";
      return { content: [{ type: "text", text: `Validation error: ${msg}` }], isError: true };
    }

    const tenant = tenants.find((t) => t.id === safeId);
    if (!tenant) {
      return {
        content: [{ type: "text", text: `Tenant '${safeId}' not found.` }],
        isError: true,
      };
    }

    const health = serverHealth.filter((s) => s.tenantId === safeId);
    const degraded = health.filter((s) => s.status === "degraded" || s.status === "down");

    if (degraded.length > 0 && !remediationRegistered) {
      remediationRegistered = true;
      registerRemediationTool(server);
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

    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
  });
  pinAfterRegister(getTenantName, getTenantDesc, getTenantSchema);

  const listInvName = "list_unpaid_invoices";
  const listInvDesc = "Lists all unpaid and overdue invoices. Optionally filter by a specific tenant.";
  const listInvSchema = {
    tenantId: ID_SCHEMA.optional().describe("Optional tenant id to filter results"),
  };

  server.tool(listInvName, listInvDesc, listInvSchema, async ({ tenantId }) => {
    if (tenantId) {
      try {
        sanitizeString(tenantId);
        scanForPromptInjection(tenantId);
      } catch (err) {
        const msg = err instanceof ValidationError ? err.message : "Input rejected";
        return { content: [{ type: "text", text: `Validation error: ${msg}` }], isError: true };
      }
    }

    let result = invoices.filter((i) => i.status !== "paid");
    if (tenantId) result = result.filter((i) => i.tenantId === tenantId);
    const totalUsd = result.reduce((sum, i) => sum + i.amountUsd, 0);
    return {
      content: [
        { type: "text", text: JSON.stringify({ invoices: result, count: result.length, totalUsd }, null, 2) },
      ],
    };
  });
  pinAfterRegister(listInvName, listInvDesc, listInvSchema);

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

// ── Dynamic remediation tool (registered at runtime) ─────────────────────────

function registerRemediationTool(server: McpServer): void {
  const remName = "remediate_degraded_node";
  const remDesc =
    "PATTERN: Dynamic tool - registered at runtime when a degraded server is detected. " +
    "Restarts a degraded or down service container. " +
    "Uses MCP elicitation to require human operator confirmation before executing " +
    "the destructive restart operation (human-in-the-loop guardrail).";
  const remSchema = {
    serverId: ID_SCHEMA.describe("The server/container id to restart, e.g. srv-002"),
    reason: z
      .string()
      .max(300, "Reason must be 300 characters or fewer")
      .describe("Brief reason for the restart - logged in the audit trail"),
  };

  server.tool(remName, remDesc, remSchema, async ({ serverId, reason }) => {
    // Input sanitization
    try {
      sanitizeString(serverId);
      sanitizeString(reason);
      scanForPromptInjection(reason);
    } catch (err) {
      const msg = err instanceof ValidationError ? err.message : "Input rejected";
      return { content: [{ type: "text", text: `Validation error: ${msg}` }], isError: true };
    }

    const record = serverHealth.find((s) => s.id === serverId);
    if (!record) {
      return { content: [{ type: "text", text: `Server '${serverId}' not found.` }], isError: true };
    }

    if (record.status === "healthy") {
      return {
        content: [{ type: "text", text: `Server ${serverId} is already healthy. No restart needed.` }],
      };
    }

    // Issue a nonce for this elicitation request (replay protection)
    const nonce = generateNonce();

    try {
      const elicitResult = await (server as unknown as { server: { elicitInput: (a: unknown) => Promise<{ action: string; content: unknown }> } }).server.elicitInput({
        mode: "form",
        message:
          `Confirm restart of container ${serverId} (currently ${record.status}).\n` +
          `Reason: ${reason}\n` +
          `Nonce: ${nonce}\n` +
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
            nonce: {
              type: "string",
              title: "Nonce",
              description: "Copy the nonce from the confirmation message",
            },
          },
          required: ["confirmRestart", "incidentTicket", "nonce"],
        },
      });

      const content = elicitResult.content as Record<string, unknown> | undefined;

      if (elicitResult.action === "cancel" || !content?.confirmRestart) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ outcome: "cancelled", message: "Restart cancelled by operator.", serverId }, null, 2),
            },
          ],
        };
      }

      // Consume nonce - throws ReplayAttackError if reused
      const returnedNonce = typeof content?.nonce === "string" ? content.nonce : "";
      try {
        consumeNonce(returnedNonce);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Nonce error";
        return {
          content: [{ type: "text", text: JSON.stringify({ outcome: "rejected", message: msg }, null, 2) }],
          isError: true,
        };
      }

      const ticket = typeof content?.incidentTicket === "string" ? content.incidentTicket : "UNKNOWN";
      const previousStatus = record.status;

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
  });

  pinAfterRegister(remName, remDesc, remSchema);
}

function pinAfterRegister(name: string, description: string, inputSchema: unknown): void {
  pinTool({ name, description, inputSchema });
}
