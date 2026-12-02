import { randomUUID } from "node:crypto";

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

// ── Redaction ─────────────────────────────────────────────────────────────────

const REDACT_PATTERNS: [RegExp, string][] = [
  [/Bearer\s+[A-Za-z0-9._-]+/gi,              "Bearer [REDACTED]"],
  [/"password"\s*:\s*"[^"]+"/gi,              '"password": "[REDACTED]"'],
  [/"token"\s*:\s*"[^"]+"/gi,                 '"token": "[REDACTED]"'],
  [/"secret"\s*:\s*"[^"]+"/gi,                '"secret": "[REDACTED]"'],
  [/"authorization"\s*:\s*"[^"]+"/gi,         '"authorization": "[REDACTED]"'],
];

function redact(text: string): string {
  let s = text;
  for (const [pattern, replacement] of REDACT_PATTERNS) s = s.replace(pattern, replacement);
  return s;
}

// ── Audit log ─────────────────────────────────────────────────────────────────

export type Decision = "ALLOW" | "DENY" | "RATE_LIMITED";

export interface AuditEntry {
  correlationId: string;
  timestamp: string;
  subject: string;
  toolName: string;
  schemaHash: string;
  decision: Decision;
  reason?: string;
  latencyMs: number;
}

const auditLog: AuditEntry[] = [];

export function logAuditEvent(entry: Omit<AuditEntry, "correlationId" | "timestamp">): string {
  const correlationId = randomUUID();
  const raw: AuditEntry = { correlationId, timestamp: new Date().toISOString(), ...entry };
  // Redact sensitive values before persisting
  const safe = JSON.parse(redact(JSON.stringify(raw))) as AuditEntry;
  auditLog.push(safe);
  return correlationId;
}

export function getAuditLog(): readonly AuditEntry[] {
  return auditLog;
}

export function clearAuditLog(): void {
  auditLog.length = 0;
}

// ── Rate limiter (sliding window per subject:tool) ───────────────────────────

const WINDOW_MS = 60_000;      // 1-minute window
const MAX_PER_WINDOW = 20;     // requests per window per identity+tool key

const windows = new Map<string, number[]>();

export function checkRateLimit(subject: string, toolName: string): void {
  const key = `${subject}:${toolName}`;
  const now = Date.now();
  const hits = (windows.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    throw new RateLimitError(`Rate limit exceeded for '${toolName}' (${MAX_PER_WINDOW} req/min)`);
  }
  hits.push(now);
  windows.set(key, hits);
}

export function resetRateLimits(): void {
  windows.clear();
}
