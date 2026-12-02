# mcp-vs-api-demo

A production-ready Node.js + TypeScript repository demonstrating the **architectural difference** between a traditional REST API and the **Model Context Protocol (MCP)** - including four senior-level MCP patterns.

---

## Executive Summary

Traditional REST APIs require clients to hardcode every endpoint path, HTTP method, query parameter, and response schema before the first request is made, coupling the client tightly to the server's implementation details and making AI-driven automation brittle. MCP (Model Context Protocol) replaces this static contract with **dynamic runtime discovery over JSON-RPC 2.0**: an AI host or autonomous agent calls `listTools()`, `listResources()`, and `listPrompts()` once at connection time, receives fully-typed schemas, and immediately knows exactly what operations the server supports without reading a line of documentation. This shifts the integration model from "developer manually wires up routes" to "AI host discovers and invokes capabilities autonomously," making MCP the foundation for truly composable, agent-first back-ends.

---

## Architecture

```
+---------------------+     +---------------------------+     +-------------------+
|  Traditional REST   |     |   MCP Server v2.0         |     |  Legacy REST API  |
|  (src/traditional-  |     |   (src/mcp-server/)       |     |  (port 3001)      |
|   api/)             |     |                           |     |                   |
|                     |     | NATIVE TOOLS:             |     | GET /api/tenants  |
| GET /api/tenants    |     |  get_tenant_status        |     | GET /api/health/  |
| GET /api/health/:id |     |  list_unpaid_invoices     |     |      :id          |
| GET /api/invoices/  |     |  [+ dynamic tools]        |     | GET /api/invoices |
|      unpaid         |     |                           |     |      /unpaid      |
|                     |     | BRIDGE TOOLS (auto):      |<--->|                   |
| Hardcoded client    |     |  bridge_get_tenants       |     | Zero rewrites -   |
| Must know all       |     |  bridge_get_server_health |     | bridge wraps HTTP |
| routes in advance   |     |  bridge_get_unpaid_inv.   |     | calls as MCP tools|
+---------------------+     |                           |     +-------------------+
                            | PATTERN 1 - DYNAMIC TOOLS:|
+---------------------+     |  When degraded detected,  |
|  MCP Client /       |     |  .tool("remediate...")    |
|  AI Host            |     |  SDK auto-sends           |
|                     |     |  list_changed notif.      |
| listTools()   <-----+---> |                           |
| onToolListChg <-----+---> | PATTERN 2 - ELICITATION:  |
| callTool()    <-----+---> |  Before restart, server   |
|                     |     |  pauses + requests human  |
| Elicitation         |     |  confirmation via         |
| handler: human  <---+---> |  elicitation/create       |
| approves restart    |     |                           |
+---------------------+     | RESOURCES + PROMPTS:      |
         |                  |  system://arch-notes      |
         |                  |  diagnose_tenant_issue    |
  TRANSPORTS:               +---------------------------+
  stdio    (demo:mcp)                 |
  HTTP /mcp (demo:http) <-------------+
  POST = JSON-RPC request
  GET  = SSE stream
```

---

## Four Advanced MCP Patterns

### Pattern 1 - Dynamic Runtime Tool Mutation
`get_tenant_status` detects degraded infrastructure and dynamically registers `remediate_degraded_node` mid-session. The MCP SDK automatically sends `notifications/tools/list_changed` to all connected clients, which re-fetch their tool lists and discover the new capability without reconnecting.

### Pattern 2 - Human-in-the-Loop Elicitation
Before executing `remediate_degraded_node`, the server calls `server.elicitInput()` to pause execution and request structured operator confirmation (`confirmRestart: boolean`, `incidentTicket: string`). The client implements the `elicitation/create` handler to present the form to a human (or auto-approve in the demo).

### Pattern 3 - Zero-Rewrite REST-to-MCP Auto-Bridge
`src/bridge/restToMcpBridge.ts` reads the shared `RouteDefinition[]` metadata and registers each legacy REST endpoint as a typed MCP tool. The original Express server is untouched. AI agents discover and call the bridged tools exactly like native MCP tools.

### Pattern 4 - Dual Transport
The same MCP server logic runs over both `stdio` (`demo:mcp`) and **Streamable HTTP** (`demo:http`, POST `/mcp` for requests, GET `/mcp` for SSE). The HTTP demo also includes a latency comparison between native MCP tools and auto-bridged REST calls.

---

## Quickstart

```bash
npm install
```

**stdio demo (core MCP patterns + wire trace):**
```bash
npm run demo:mcp
```

**Streamable HTTP demo (dual transport + REST bridge):**
```bash
npm run demo:http
```

**Traditional REST API demo (shows coupling problems):**
```bash
npm run demo:api
```

---

## Architecture Comparison

| Dimension | Traditional REST API | Model Context Protocol |
|---|---|---|
| **Discovery** | Static - client must know routes in advance | Dynamic - `listTools()` at runtime |
| **Coupling** | Tight - breaking a route breaks clients | Loose - schema-first, versioned contracts |
| **Context and State** | Stateless HTTP; context re-sent every request | Persistent session; resources carry live context |
| **Transport** | HTTP only | stdio, SSE, Streamable HTTP (pluggable) |
| **Tool Mutation** | Requires client redeploy | Runtime registration + notifications/tools/list_changed |
| **Human Guardrails** | Custom middleware per endpoint | First-class `elicitation/create` protocol |
| **AI Compatibility** | Needs OpenAPI spec or custom wrapper | Native - any MCP host connects directly |

---

## Project Structure

```
mcp-vs-api-demo/
├── src/
│   ├── data/
│   │   └── mockStore.ts              # Shared in-memory dataset
│   ├── traditional-api/
│   │   ├── routeRegistry.ts          # Shared route metadata (REST + bridge)
│   │   ├── server.ts                 # Express REST API
│   │   └── client.ts                 # Hardcoded REST client demo
│   ├── mcp-server/
│   │   ├── server.ts                 # MCP server factory (tools, resources, prompts)
│   │   ├── serverStdio.ts            # stdio transport entry point
│   │   ├── serverHttp.ts             # Streamable HTTP transport entry point
│   │   ├── client.ts                 # stdio client (wire trace + elicitation)
│   │   └── clientHttp.ts             # HTTP client demo (bridge + latency comparison)
│   └── bridge/
│       └── restToMcpBridge.ts        # REST-to-MCP auto-bridge utility
├── package.json
├── tsconfig.json
└── README.md
```

---

## Tech Stack

| Package | Purpose |
|---|---|
| `@modelcontextprotocol/sdk` | Official MCP server + client SDK |
| `express` | REST API and HTTP MCP transport host |
| `zod` | Runtime schema validation for MCP tool inputs |
| `tsx` | Zero-config TypeScript runner |
| `typescript 5.7` | ES2022 + NodeNext module resolution |
