import express from "express";
import { routes } from "./routeRegistry.js";

const app = express();
const PORT = 3001;

const SAFE_ID = /^[a-zA-Z0-9-]{1,32}$/;

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  res.removeHeader("X-Powered-By");
  next();
});

app.use(express.json({ limit: "16kb" }));

// Register all routes from the shared route registry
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

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Traditional REST API running on http://127.0.0.1:${PORT}`);
});

export default app;
