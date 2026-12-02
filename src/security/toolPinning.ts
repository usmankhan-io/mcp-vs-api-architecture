import { createHash } from "node:crypto";

export class ToolIntegrityViolationError extends Error {
  constructor(toolName: string) {
    super(`Tool integrity violation: definition of '${toolName}' has been tampered with`);
    this.name = "ToolIntegrityViolationError";
  }
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: unknown;
}

const pinManifest = new Map<string, string>();
const definitionRegistry = new Map<string, ToolDefinition>();

export function hashToolDefinition(tool: ToolDefinition): string {
  const canonical = JSON.stringify({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function pinTool(tool: ToolDefinition): void {
  const hash = hashToolDefinition(tool);
  pinManifest.set(tool.name, hash);
  definitionRegistry.set(tool.name, { ...tool });
}

export function verifyTool(tool: ToolDefinition): void {
  const expected = pinManifest.get(tool.name);
  if (!expected) throw new ToolIntegrityViolationError(tool.name);
  const actual = hashToolDefinition(tool);
  if (actual !== expected) throw new ToolIntegrityViolationError(tool.name);
}

export function getDefinition(name: string): ToolDefinition | undefined {
  return definitionRegistry.get(name);
}

export function getPinManifest(): ReadonlyMap<string, string> {
  return pinManifest;
}

export function resetPins(): void {
  pinManifest.clear();
  definitionRegistry.clear();
}
