import express from "express";
import { tenants, serverHealth, invoices } from "../data/mockStore.js";

const app = express();
const PORT = 3001;

// GET /api/tenants — returns all tenants
app.get("/api/tenants", (_req, res) => {
  res.json({ tenants });
});

// GET /api/server-health/:id — returns health for a specific server by id
app.get("/api/server-health/:id", (req, res) => {
  const record = serverHealth.find((s) => s.id === req.params.id);
  if (!record) {
    res.status(404).json({ error: `No server found with id: ${req.params.id}` });
    return;
  }
  res.json({ server: record });
});

// GET /api/invoices/unpaid — returns all unpaid + overdue invoices
app.get("/api/invoices/unpaid", (_req, res) => {
  const unpaid = invoices.filter((i) => i.status !== "paid");
  res.json({ invoices: unpaid, total: unpaid.length });
});

app.listen(PORT, () => {
  console.log(`Traditional REST API server running on http://localhost:${PORT}`);
});

export default app;
