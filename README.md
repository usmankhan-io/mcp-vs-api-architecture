# mcp-vs-api-demo

A production-ready Node.js + TypeScript repository that demonstrates the **architectural difference** between a traditional REST API and the **Model Context Protocol (MCP)** using the official `@modelcontextprotocol/sdk`.

---

## Executive Summary

Traditional REST APIs require clients to hardcode every endpoint path, HTTP method, query parameter, and response schema before the first request is made — coupling the client tightly to the server's implementation details and making AI-driven automation brittle. MCP (Model Context Protocol) replaces this static contract with **dynamic runtime discovery over JSON-RPC 2.0**: an AI host or autonomous agent calls `listTools()`, `listResources()`, and `listPrompts()` once at connection time, receives fully-typed schemas, and immediately knows exactly what operations the server supports — without reading a line of documentation. This shifts the integration model from "developer manually wires up routes" to "AI host discovers and invokes capabilities autonomously," making MCP the foundation for truly composable, agent-first back-ends.

---

## Architecture Comparison

| Dimension | Traditional REST API | Model Context Protocol (MCP) |
|---|---|---|
| **Discovery** | Static — client must know routes in advance | Dynamic — `listTools()` / `listResources()` at runtime |
| **Coupling** | Tight — breaking a route silently breaks clients | Loose — schema-first, versioned capability contracts |
| **Context & State** | Stateless HTTP; context re-sent every request | Persistent session; resources carry live system context |
| **Transport** | HTTP/1.1 or HTTP/2 | stdio, SSE, or WebSocket (pluggable via SDK) |
| **AI Compatibility** | Requires a custom wrapper or OpenAPI spec | Native — any MCP host (Claude Desktop, agents) connects directly |

---

## Project Structure

```
mcp-vs-api-demo/
├── src/
│   ├── data/
│   │   └── mockStore.ts          # Shared in-memory dataset (tenants, servers, invoices)
│   ├── traditional-api/
│   │   ├── server.ts             # Express REST API (/api/tenants, /api/server-health/:id, /api/invoices/unpaid)
│   │   └── client.ts             # Hardcoded REST client demo
│   └── mcp-server/
│       ├── server.ts             # MCP server — tools, resources, prompts
│       └── client.ts             # MCP client — dynamic discovery & invocation
├── package.json
├── tsconfig.json
└── README.md
```

---

## Quickstart

```bash
npm install && npm run demo:mcp
```

### Expected Output

```
╔══════════════════════════════════════════════════════════════╗
║          MCP DYNAMIC DISCOVERY DEMO                         ║
╚══════════════════════════════════════════════════════════════╝

✓ Spawning MCP server via StdioClientTransport…
✓ Connected. No hardcoded routes. Discovering capabilities now…

══════════════════════════════════════════════════════════════
  Phase 1 — Runtime Tool Discovery  (client.listTools)
══════════════════════════════════════════════════════════════

  Discovered 3 tools at runtime:

  🔧 get_tenant_status
     Returns the current status, plan, and region for a SaaS tenant.
     param: tenantId — The unique tenant identifier, e.g. tenant-001

  🔧 restart_service_container
     Simulates restarting a degraded or down service container for a tenant.
     param: serverId — The server/container id, e.g. srv-002

  🔧 list_unpaid_invoices
     Lists all unpaid and overdue invoices. Optionally filter by a specific tenant.
     param: tenantId — Optional tenant id to filter results

  ... (resource, prompt discovery, tool invocations, and summary follow)
```

---

## Also try the traditional REST API demo

```bash
npm run demo:api
```

This runs the Express server inline and makes three hardcoded `fetch()` calls, clearly showing the coupling and magic-string problems that MCP eliminates.

---

## Tech Stack

| Package | Purpose |
|---|---|
| `@modelcontextprotocol/sdk` | Official MCP server + client SDK |
| `express` | Lightweight HTTP server for the REST demo |
| `zod` | Runtime schema validation for MCP tool inputs |
| `tsx` | Zero-config TypeScript runner (no build step needed) |
| `typescript 5.7` | ES2022 + NodeNext module resolution |

---

## Key Concepts Demonstrated

- **`McpServer` + `StdioServerTransport`** — current SDK API (no deprecated methods)
- **Tools** with strict `zod` input schemas: `get_tenant_status`, `restart_service_container`, `list_unpaid_invoices`
- **Resources**: `system://architecture-notes` — live system metadata, read without a hardcoded URL
- **Prompts**: `diagnose_tenant_issue` — a reusable, parameterised prompt template for AI agents
- **`Client` + `StdioClientTransport`** — connects to `server.ts` as a subprocess, discovers all capabilities at runtime, and invokes tools — the same pattern Claude Desktop uses internally
