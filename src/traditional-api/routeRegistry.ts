import { tenants, serverHealth, invoices } from "../data/mockStore.js";

export interface RouteParam {
  name: string;
  in: "path" | "query";
  description: string;
  required: boolean;
}

export interface RouteDefinition {
  method: "GET";
  path: string;
  toolName: string;
  description: string;
  params: RouteParam[];
  handler: (params: Record<string, string>) => unknown;
}

export const routes: RouteDefinition[] = [
  {
    method: "GET",
    path: "/api/tenants",
    toolName: "get_tenants",
    description: "Returns all SaaS tenants with their plan and status",
    params: [],
    handler: () => ({ tenants: tenants.map((t) => ({ ...t })) }),
  },
  {
    method: "GET",
    path: "/api/server-health/:id",
    toolName: "get_server_health",
    description: "Returns health metrics for a specific server by its id",
    params: [
      {
        name: "id",
        in: "path",
        description: "Server id, e.g. srv-001",
        required: true,
      },
    ],
    handler: ({ id }) => {
      const record = serverHealth.find((s) => s.id === id);
      return record ? { server: { ...record } } : null;
    },
  },
  {
    method: "GET",
    path: "/api/invoices/unpaid",
    toolName: "get_unpaid_invoices",
    description: "Returns all unpaid and overdue invoices across all tenants",
    params: [],
    handler: () => {
      const unpaid = invoices.filter((i) => i.status !== "paid").map((i) => ({ ...i }));
      return { invoices: unpaid, total: unpaid.length };
    },
  },
];
