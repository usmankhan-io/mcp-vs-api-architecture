/**
 * REST-to-MCP Auto-Bridge (PATTERN 3)
 *
 * Takes a RouteDefinition[] (the same metadata used to build the Express server)
 * and dynamically registers each route as a typed MCP tool.
 *
 * Zero backend rewrites: the original REST server stays untouched.
 * The bridge fetches each endpoint over HTTP and wraps the JSON response
 * as an MCP tool result, making legacy microservices instantly discoverable
 * by any MCP-compatible AI host.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { RouteDefinition } from "../traditional-api/routeRegistry.js";

const ID_REGEX = /^[a-zA-Z0-9-]{1,64}$/;
const LOCALHOST_ORIGIN = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const MAX_BRIDGE_RESPONSE_BYTES = 1024 * 512; // 512 KB

function assertLocalhostBaseUrl(baseUrl: string): void {
  try {
    const { origin } = new URL(baseUrl);
    if (!LOCALHOST_ORIGIN.test(origin)) {
      throw new Error("Bridge baseUrl must point to localhost.");
    }
  } catch {
    throw new Error(`Invalid or non-localhost bridge baseUrl: ${baseUrl}`);
  }
}

export function bridgeRestToMcp(
  server: McpServer,
  routeDefinitions: RouteDefinition[],
  baseUrl: string
): void {
  assertLocalhostBaseUrl(baseUrl);

  for (const route of routeDefinitions) {
    // Build a Zod schema from the route's param definitions
    const schemaShape: Record<string, z.ZodTypeAny> = {};
    for (const param of route.params) {
      let field: z.ZodTypeAny = z
        .string()
        .regex(ID_REGEX, "Only alphanumeric characters and hyphens allowed, max 64 chars")
        .describe(param.description);
      if (!param.required) field = field.optional();
      schemaShape[param.name] = field;
    }

    server.tool(
      `bridge_${route.toolName}`,
      `[REST Bridge] ${route.description}  (${route.method} ${route.path} -> ${baseUrl})`,
      schemaShape,
      async (args) => {
        // Substitute path params and build the final URL
        let url = `${baseUrl}${route.path}`;
        for (const param of route.params.filter((p) => p.in === "path")) {
          const value = (args as Record<string, string | undefined>)[param.name] ?? "";
          url = url.replace(`:${param.name}`, encodeURIComponent(value));
        }

        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
          if (!res.ok) {
            return {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    { error: `REST endpoint returned HTTP ${res.status}.` },
                    null,
                    2
                  ),
                },
              ],
              isError: true,
            };
          }

          // Guard against oversized responses
          const contentLength = res.headers.get("content-length");
          if (contentLength && parseInt(contentLength, 10) > MAX_BRIDGE_RESPONSE_BYTES) {
            return {
              content: [{ type: "text", text: JSON.stringify({ error: "Bridge response too large." }) }],
              isError: true,
            };
          }

          const raw = await res.text();
          if (raw.length > MAX_BRIDGE_RESPONSE_BYTES) {
            return {
              content: [{ type: "text", text: JSON.stringify({ error: "Bridge response too large." }) }],
              isError: true,
            };
          }

          const data: unknown = JSON.parse(raw);
          return {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          // Do not echo the internal URL in user-facing errors
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({ error: `Bridge fetch failed: ${msg}` }, null, 2),
              },
            ],
            isError: true,
          };
        }
      }
    );
  }
}
