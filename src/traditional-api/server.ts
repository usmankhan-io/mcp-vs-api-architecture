import express from "express";
import { tenants, serverHealth, invoices } from "../data/mockStore.js";

const app = express();
const PORT = 3001;

// Security headers on every response
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  res.removeHeader("X-Powered-By");
  next();
});

// Limit JSON body size
app.use(express.json({ limit: "16kb" }));

// Validate that a path param looks like a known id (alphanumeric + hyphens, max 32 chars)
const SAFE_ID = /^[a-zA-Z0-9-]{1,32}$/;

// GET /api/tenants — returns all tenants
app.get("/api/tenants", (_req, res) => {
  res.json({ tenants });
});

// GET /api/server-health/:id — returns health for a specific server by id
app.get("/api/server-health/:id", (req, res) => {
  const rawId = req.params.id;
  if (!SAFE_ID.test(rawId)) {
    res.status(400).json({ error: "Invalid server id format." });
    return;
  }
  const record = serverHealth.find((s) => s.id === rawId);
  if (!record) {
    res.status(404).json({ error: "Server not found." });
    return;
  }
  res.json({ server: record });
});

// GET /api/invoices/unpaid — returns all unpaid + overdue invoices
app.get("/api/invoices/unpaid", (_req, res) => {
  const unpaid = invoices.filter((i) => i.status !== "paid");
  res.json({ invoices: unpaid, total: unpaid.length });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Traditional REST API server running on http://127.0.0.1:${PORT}`);
});

export default app;
