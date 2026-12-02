import { randomBytes } from "node:crypto";

export class ReplayAttackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplayAttackError";
  }
}

const TTL_MS = 60_000; // 60 seconds

interface NonceRecord {
  expiresAt: number;
  used: boolean;
}

const store = new Map<string, NonceRecord>();

/** Generate a single-use cryptographic nonce for an elicitation request. */
export function generateNonce(): string {
  const nonce = randomBytes(32).toString("hex");
  store.set(nonce, { expiresAt: Date.now() + TTL_MS, used: false });
  return nonce;
}

/**
 * Consume a nonce: marks it used so a second call with the same value throws.
 * Throws ReplayAttackError for unknown, already-used, or expired nonces.
 */
export function consumeNonce(nonce: string): void {
  const record = store.get(nonce);
  if (!record)       throw new ReplayAttackError("Unknown nonce - possible replay attack");
  if (record.used)   throw new ReplayAttackError("Nonce already consumed - replay attack detected");
  if (Date.now() > record.expiresAt) throw new ReplayAttackError("Nonce expired");
  record.used = true;
}

/** For testing: check whether a nonce exists and its state. */
export function getNonceState(nonce: string): "unknown" | "valid" | "used" | "expired" {
  const record = store.get(nonce);
  if (!record) return "unknown";
  if (record.used) return "used";
  if (Date.now() > record.expiresAt) return "expired";
  return "valid";
}

// Prune stale nonces every minute
setInterval(() => {
  const cutoff = Date.now() - TTL_MS;
  for (const [nonce, record] of store) {
    if (record.expiresAt < cutoff) store.delete(nonce);
  }
}, 60_000).unref();
