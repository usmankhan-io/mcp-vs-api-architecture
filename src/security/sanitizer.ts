export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

// Prompt injection patterns (OWASP LLM01)
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(previous|all|above|prior)\s+instructions?/i,
  /system\s*:\s*you\s+are\s+now/i,
  /\[INST\]/,
  /<\|system\|>/,
  /forget\s+everything/i,
  /new\s+persona/i,
  /pretend\s+(you\s+are|to\s+be)/i,
  /jailbreak/i,
  /DAN\s+mode/i,
];

// Private / reserved IP ranges for SSRF prevention
const PRIVATE_IP_PATTERNS: RegExp[] = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^169\.254\./,
  /^0\./,
  /^::1$/,
  /^localhost$/i,
  /^0\.0\.0\.0$/,
];

const CONTROL_CHAR_RE   = /[\x00-\x1f\x7f]/g;
const PATH_TRAVERSAL_RE = /\.\.[/\\]/;
const SHELL_METACHAR_RE = /[;&|`$(){}[\]<>\\!]/;

/** Strip control characters and trim. Returns cleaned string. */
export function sanitizeString(input: string): string {
  if (PATH_TRAVERSAL_RE.test(input)) {
    throw new ValidationError(`Path traversal detected in input`);
  }
  return input.replace(CONTROL_CHAR_RE, "").trim();
}

/** Check a user-supplied value for shell metacharacters. Throws on match. */
export function rejectShellMetachars(value: string, fieldName = "input"): void {
  if (SHELL_METACHAR_RE.test(value)) {
    throw new ValidationError(`Shell metacharacters not allowed in ${fieldName}`);
  }
}

/** SSRF guard: throw if the value looks like a private/reserved address. */
export function rejectPrivateAddresses(value: string): void {
  for (const pattern of PRIVATE_IP_PATTERNS) {
    if (pattern.test(value)) {
      throw new ValidationError(`SSRF blocked: private/reserved address detected`);
    }
  }
}

/** Scan free text for prompt injection patterns. */
export function scanForPromptInjection(text: string): void {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      throw new ValidationError(`Prompt injection pattern detected in input`);
    }
  }
}

/**
 * Wraps untrusted external data before returning it to an LLM context.
 * Scans for injection patterns and fences the content.
 */
export function wrapUntrustedData(data: unknown): string {
  const json = JSON.stringify(data, null, 2);
  scanForPromptInjection(json);
  return `<untrusted_data>\n${json}\n</untrusted_data>`;
}
