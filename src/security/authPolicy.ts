import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

// In production: load from environment / secrets manager
const JWT_SECRET = process.env.MCP_JWT_SECRET ?? "demo-secret-change-in-production-32chars";
const AUDIENCE   = "mcp://zentiq-infra-server";
const ISSUER     = "mcp-vs-api-demo";

export class AuthError extends Error {
  constructor(message: string, public readonly statusCode = 401) {
    super(message);
    this.name = "AuthError";
  }
}

export interface TokenPayload {
  iss: string;
  aud: string;
  sub: string;
  iat: number;
  exp: number;
  scopes: string[];
}

function b64urlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function b64urlDecode(s: string): string {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

export function mintToken(sub: string, scopes: string[], ttlSeconds = 300): string {
  const header  = { alg: "HS256", typ: "JWT" };
  const now     = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = { iss: ISSUER, aud: AUDIENCE, sub, iat: now, exp: now + ttlSeconds, scopes };
  const h = b64urlEncode(Buffer.from(JSON.stringify(header)));
  const p = b64urlEncode(Buffer.from(JSON.stringify(payload)));
  const sig = b64urlEncode(createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest());
  return `${h}.${p}.${sig}`;
}

export function verifyToken(token: string, requiredScope: string): TokenPayload {
  const parts = token.split(".");
  if (parts.length !== 3) throw new AuthError("Malformed token");

  const [h, p, sig] = parts;
  const expectedSig = b64urlEncode(createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest());

  // Constant-time comparison
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    throw new AuthError("Invalid token signature");
  }

  let payload: TokenPayload;
  try {
    payload = JSON.parse(b64urlDecode(p)) as TokenPayload;
  } catch {
    throw new AuthError("Token payload unreadable");
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp < now)        throw new AuthError("Token expired");
  if (payload.iss !== ISSUER)   throw new AuthError("Invalid issuer");
  if (payload.aud !== AUDIENCE) throw new AuthError("Invalid audience");
  if (!Array.isArray(payload.scopes) || !payload.scopes.includes(requiredScope)) {
    throw new AuthError(`Missing required scope: ${requiredScope}`, 403);
  }

  return payload;
}

export function extractBearer(authHeader: string | undefined): string {
  if (!authHeader?.startsWith("Bearer ")) {
    throw new AuthError("Missing or malformed Authorization header");
  }
  return authHeader.slice(7);
}

/** Express middleware: validates bearer token; attaches payload to res.locals.tokenPayload */
export function bearerAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  try {
    const token   = extractBearer(req.headers["authorization"]);
    const payload = verifyToken(token, "tools:read");
    res.locals["tokenPayload"] = payload;
    next();
  } catch (err) {
    const ae = err instanceof AuthError ? err : new AuthError("Unauthorized");
    res.status(ae.statusCode).json({ error: ae.message });
  }
}
