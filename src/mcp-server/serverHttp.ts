/**
 * MCP Streamable HTTP Server
 *
 * Runs the same MCP server over HTTP instead of stdio.
 * Each POST to /mcp is a JSON-RPC 2.0 message.
 * GET /mcp opens a Server-Sent Events stream for server-to-client messages.
 *
 * Used by: npm run demo:http
 */

import express from "express";
import { randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./server.js";
import { bridgeRestToMcp } from "../bridge/restToMcpBridge.js";
import { routes } from "../traditional-api/routeRegistry.js";

export const HTTP_PORT = 3002;
export const REST_PORT = 3001;

export async function startHttpMcpServer(): Promise<() => Promise<void>> {
  // Start the legacy REST API so the bridge can call it
  const restApp = express();
  restApp.use(express.json({ limit: "16kb" }));
  const SAFE_ID = /^[a-zA-Z0-9-]{1,32}$/;
  for (const route of routes) {
    restApp.get(route.path, (req, res) => {
      if (req.params.id !== undefined && !SAFE_ID.test(req.params.id)) {
        res.status(400).json({ error: "Invalid id format." });
        return;
      }
      const result = route.handler(req.params as Record<string, string>);
      if (result === null) { res.status(404).json({ error: "Not found." }); return; }
      res.json(result);
    });
  }
  const restServer = restApp.listen(REST_PORT, "127.0.0.1");

  // Create the MCP server and add bridge tools pointing at the REST API
  const mcpServer = createMcpServer();
  bridgeRestToMcp(mcpServer, routes, `http://127.0.0.1:${REST_PORT}`);

  // Create Streamable HTTP transport (stateful session)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });

  await mcpServer.connect(transport);

  // Expose /mcp endpoint for POST (JSON-RPC) and GET (SSE)
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  // Security headers on every response
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store");
    res.removeHeader("X-Powered-By");
    next();
  });

  app.post("/mcp", async (req, res) => {
    await transport.handleRequest(req, res, req.body);
  });

  app.get("/mcp", async (req, res) => {
    await transport.handleRequest(req, res);
  });

  app.delete("/mcp", async (req, res) => {
    await transport.handleRequest(req, res);
  });

  const httpServer = app.listen(HTTP_PORT, "127.0.0.1");

  return () =>
    new Promise((resolve) => {
      httpServer.close(() => {
        restServer.close(() => resolve());
      });
    });
}
