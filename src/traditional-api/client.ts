/**
 * Traditional REST API Client
 *
 * Demonstrates the classic coupling problem: the client must know every
 * endpoint path, HTTP method, query parameter, and response shape in
 * advance. There is no runtime discovery - if the server changes a route
 * the client silently breaks.
 */

import { createServer } from "http";
import express from "express";
import { routes } from "./routeRegistry.js";
import type { Tenant, ServerHealth, Invoice } from "../data/mockStore.js";

const SAFE_ID = /^[a-zA-Z0-9-]{1,32}$/;

const app = express();

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  res.removeHeader("X-Powered-By");
  next();
});

app.use(express.json({ limit: "16kb" }));

for (const route of routes) {
  app.get(route.path, (req, res) => {
    if (req.params.id !== undefined && !SAFE_ID.test(req.params.id)) {
      res.status(400).json({ error: "Invalid id format." });
      return;
    }
    const result = route.handler(req.params as Record<string, string>);
    if (result === null) {
      res.status(404).json({ error: "Not found." });
      return;
    }
    res.json(result);
  });
}

const server = createServer(app);

function truncate(s: string, max = 120): string {
  return s.length > max ? s.slice(0, max) + "..." : s;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${truncate(body)}`);
  }
  return res.json() as Promise<T>;
}

function printSection(title: string) {
  console.log("\n" + "-".repeat(60));
  console.log(`  ${title}`);
  console.log("-".repeat(60));
}

server.listen(3001, "127.0.0.1", async () => {
  const BASE = `http://127.0.0.1:3001`;

  console.log("\n╔══════════════════════════════════════════════════════════╗");
  console.log("║          TRADITIONAL REST API DEMO                      ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log("\n Problem: The client must HARDCODE every route, method,");
  console.log("   parameter name, and response shape. No runtime discovery.");

  printSection("Step 1 - Hardcoded route: GET /api/tenants");
  console.log("   Client code: fetch(`${BASE}/api/tenants`)");
  const { tenants: ts } = await fetchJson<{ tenants: Tenant[] }>(`${BASE}/api/tenants`);
  console.log(`   Received ${ts.length} tenants:`);
  ts.forEach((t) => console.log(`     - [${t.id}] ${t.name} (${t.status})`));

  printSection("Step 2 - Hardcoded path param: GET /api/server-health/srv-002");
  console.log("   Client code: fetch(`${BASE}/api/server-health/srv-002`)");
  const { server: srv } = await fetchJson<{ server: ServerHealth }>(
    `${BASE}/api/server-health/srv-002`
  );
  console.log(`   ${srv.service} -> status: ${srv.status}, CPU: ${srv.cpuPercent}%`);

  printSection("Step 3 - Hardcoded route: GET /api/invoices/unpaid");
  console.log("   Client code: fetch(`${BASE}/api/invoices/unpaid`)");
  const { invoices: inv, total } = await fetchJson<{ invoices: Invoice[]; total: number }>(
    `${BASE}/api/invoices/unpaid`
  );
  console.log(`   ${total} unpaid/overdue invoices:`);
  inv.forEach((i) =>
    console.log(`     - [${i.id}] ${i.description} $${i.amountUsd} (${i.status})`)
  );

  console.log("\n" + "-".repeat(60));
  console.log("\n Limitations visible in this demo:");
  console.log("   - Every route is a magic string hardcoded in the client");
  console.log("   - Client breaks silently if a route renames or moves");
  console.log("   - No self-describing schema - devs must read external docs");
  console.log("   - AI agents cannot discover capabilities at runtime\n");

  server.close();
});
