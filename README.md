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
│   ├── bridge/
│   │   └── restToMcpBridge.ts        # REST-to-MCP auto-bridge utility
│   └── security/
│       ├── toolPinning.ts            # SHA-256 tool definition integrity hashing
│       ├── httpGuard.ts              # DNS rebinding + header/body parity middleware
│       ├── authPolicy.ts             # HMAC-SHA256 JWT mint/verify + Express middleware
│       ├── sanitizer.ts              # Input sanitization + prompt injection defence
│       ├── elicitationNonce.ts       # Single-use nonces for elicitation replay protection
│       ├── auditLogger.ts            # Sliding window rate limiter + structured audit log
│       └── securityAuditTest.ts      # Attack simulation test suite (npm run test:security)
├── package.json
├── tsconfig.json
└── README.md
```

---

## Security Architecture + Threat Model

This codebase implements **7 enterprise security controls** aligned with the MCP specification (2026-07-28) and the OWASP MCP Security guidelines. Run the attack simulation suite with:

```
npm run test:security
```

| # | Control | File | Threat Mitigated |
|---|---|---|---|
| 1 | **Tool Definition Integrity Pinning** | `security/toolPinning.ts` | MCP-S4 Tool Poisoning - SHA-256 pins each tool's name + description + schema at registration; any post-registration mutation raises `ToolIntegrityViolationError` |
| 2 | **DNS Rebinding + Header/Body Parity** | `security/httpGuard.ts` | MCP-S6 DNS Rebinding - Origin header validated against localhost allowlist; `Mcp-Method`/`Mcp-Name` headers must match JSON-RPC body to prevent spoofing |
| 3 | **Zero-Trust JWT Auth** | `security/authPolicy.ts` | MCP-S1 Unauthorized Access - HMAC-SHA256 bearer tokens, audience-bound to `mcp://zentiq-infra-server`, per-tool scopes (`tools:read`, `tools:remediate`), constant-time signature comparison |
| 4 | **Input Sanitization + Prompt Injection Defence** | `security/sanitizer.ts` | OWASP LLM01 Prompt Injection + LLM04 Data Poisoning - control-char stripping, path traversal blocking, shell metachar rejection, SSRF IP-range checks, 9 injection-pattern regexes |
| 5 | **Elicitation Replay Protection** | `security/elicitationNonce.ts` | MCP-S8 Replay Attacks - cryptographically random 32-byte nonces, 60-second TTL, single-use enforcement; a second `consumeNonce()` call raises `ReplayAttackError` |
| 6 | **Rate Limiting + Audit Ledger** | `security/auditLogger.ts` | MCP-S9 Resource Exhaustion + compliance logging - sliding window (20 req/min per identity+tool), structured JSON audit entries, automatic credential redaction |
| 7 | **Attack Simulation Test Suite** | `security/securityAuditTest.ts` | Verifies all 6 controls block real attacks at runtime: DNS rebinding, header spoofing, bad JWT, tool tampering, path traversal/SSRF/prompt injection, nonce replay, rate limit exhaustion |

### Threat Model Summary

```
Attacker surface             Control applied
-------------------------------------------
DNS rebinding from browser   originGuard middleware (allowlist)
Mcp-Method header spoofing   headerBodyParityGuard middleware
Unauthenticated MCP calls    bearerAuthMiddleware (401/403)
Tampered tool description    pinTool + verifyTool (SHA-256)
Prompt injection in args     scanForPromptInjection regex suite
Path traversal in args       sanitizeString path-traversal check
SSRF via tool arg            rejectPrivateAddresses IP-range check
Elicitation replay           generateNonce + consumeNonce (single-use)
Brute-force / enumeration    checkRateLimit sliding window (20/min)
Credential leaks in logs     redact() patterns before log.push()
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
