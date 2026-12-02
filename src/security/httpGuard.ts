import type { Request, Response, NextFunction } from "express";

// Only allow requests originating from localhost
const ALLOWED_ORIGINS = new Set([
  "http://127.0.0.1:3002",
  "http://localhost:3002",
]);

/**
 * DNS rebinding guard: rejects requests whose Origin header is not on the
 * localhost allowlist. Requests without an Origin header (direct curl, same-
 * origin browser) pass through.
 */
export function originGuard(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers["origin"];
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    res.status(403).json({ error: "Forbidden: Origin not in allowlist" });
    return;
  }
  next();
}

/**
 * Header/body parity guard: if Mcp-Method or Mcp-Name headers are present on
 * a POST, they must match the JSON-RPC method / params.name in the body.
 * A mismatch is a spoofing attempt.
 */
export function headerBodyParityGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== "POST" || !req.body) { next(); return; }

  const headerMethod = req.headers["mcp-method"] as string | undefined;
  const headerName   = req.headers["mcp-name"]   as string | undefined;
  const body = req.body as { method?: string; params?: { name?: string } };

  if (headerMethod && body.method && headerMethod !== body.method) {
    res.status(400).json({
      error: "Bad Request: Mcp-Method header disagrees with JSON-RPC body method",
    });
    return;
  }

  if (headerName && body.params?.name && headerName !== body.params.name) {
    res.status(400).json({
      error: "Bad Request: Mcp-Name header disagrees with JSON-RPC params.name",
    });
    return;
  }

  next();
}
