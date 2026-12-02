/**
 * Traditional REST API Client
 *
 * Demonstrates the classic coupling problem: the client must know every
 * endpoint path, HTTP method, query parameters, and response shape in
 * advance. There is no runtime discovery — if the server changes a route
 * the client silently breaks.
 */

import { createServer } from "http";
import express from "express";
import { tenants, serverHealth, invoices } from "../data/mockStore.js";

// ── Inline server setup (so this file is self-contained) ─────────────────────
const app = express();
const PORT = 3001;

app.get("/api/tenants", (_req, res) => {
  res.json({ tenants });
});

app.get("/api/server-health/:id", (req, res) => {
  const record = serverHealth.find((s) => s.id === req.params.id);
  if (!record) {
    res.status(404).json({ error: `No server found with id: ${req.params.id}` });
    return;
  }
  res.json({ server: record });
});

app.get("/api/invoices/unpaid", (_req, res) => {
  const unpaid = invoices.filter((i) => i.status !== "paid");
  res.json({ invoices: unpaid, total: unpaid.length });
});

const server = createServer(app);

// ── Helper ────────────────────────────────────────────────────────────────────
async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

function printSection(title: string) {
  console.log("\n" + "─".repeat(60));
  console.log(`  ${title}`);
  console.log("─".repeat(60));
}

// ── Demo ──────────────────────────────────────────────────────────────────────
server.listen(PORT, async () => {
  const BASE = `http://localhost:${PORT}`;

  console.log("\n╔══════════════════════════════════════════════════════════╗");
  console.log("║          TRADITIONAL REST API DEMO                      ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log("\n⚠  Problem: The client must HARDCODE every route, method,");
  console.log("   parameter name, and response shape. No runtime discovery.");

  // 1. Hardcoded route: GET /api/tenants
  printSection("Step 1 — Hardcoded route: GET /api/tenants");
  console.log("   Client code: fetch(`${BASE}/api/tenants`)");
  const { tenants: ts } = await fetchJson<{ tenants: typeof tenants }>(
    `${BASE}/api/tenants`
  );
  console.log(`   ✓ Received ${ts.length} tenants:`);
  ts.forEach((t) => console.log(`     • [${t.id}] ${t.name} — ${t.status}`));

  // 2. Hardcoded route with path param: GET /api/server-health/:id
  printSection("Step 2 — Hardcoded path param: GET /api/server-health/srv-002");
  console.log("   Client code: fetch(`${BASE}/api/server-health/srv-002`)");
  const { server: srv } = await fetchJson<{
    server: (typeof serverHealth)[0];
  }>(`${BASE}/api/server-health/srv-002`);
  console.log(`   ✓ ${srv.service} → status: ${srv.status}, CPU: ${srv.cpuPercent}%`);

  // 3. Hardcoded route: GET /api/invoices/unpaid
  printSection("Step 3 — Hardcoded route: GET /api/invoices/unpaid");
  console.log("   Client code: fetch(`${BASE}/api/invoices/unpaid`)");
  const { invoices: inv, total } = await fetchJson<{
    invoices: typeof invoices;
    total: number;
  }>(`${BASE}/api/invoices/unpaid`);
  console.log(`   ✓ ${total} unpaid/overdue invoices:`);
  inv.forEach((i) =>
    console.log(`     • [${i.id}] ${i.description} — $${i.amountUsd} (${i.status})`)
  );

  console.log("\n─".repeat(60));
  console.log("\n❌ Limitations visible in this demo:");
  console.log("   • Every route is a magic string hardcoded in the client");
  console.log("   • Client breaks silently if a route renames or moves");
  console.log("   • No self-describing schema — devs must read external docs");
  console.log("   • AI agents cannot discover capabilities at runtime\n");

  server.close();
});
