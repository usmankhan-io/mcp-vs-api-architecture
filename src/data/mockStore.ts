export interface Tenant {
  id: string;
  name: string;
  plan: "starter" | "pro" | "enterprise";
  status: "active" | "suspended" | "provisioning";
  region: string;
  createdAt: string;
}

export interface ServerHealth {
  id: string;
  tenantId: string;
  service: string;
  status: "healthy" | "degraded" | "down";
  cpuPercent: number;
  memoryPercent: number;
  lastChecked: string;
}

export interface Invoice {
  id: string;
  tenantId: string;
  amountUsd: number;
  dueDate: string;
  status: "paid" | "unpaid" | "overdue";
  description: string;
}

export const tenants: Tenant[] = [
  {
    id: "tenant-001",
    name: "Acme Corp",
    plan: "enterprise",
    status: "active",
    region: "us-east-1",
    createdAt: "2023-01-15",
  },
  {
    id: "tenant-002",
    name: "Globex Industries",
    plan: "pro",
    status: "active",
    region: "eu-west-1",
    createdAt: "2023-06-20",
  },
  {
    id: "tenant-003",
    name: "Initech LLC",
    plan: "starter",
    status: "suspended",
    region: "us-west-2",
    createdAt: "2024-02-10",
  },
  {
    id: "tenant-004",
    name: "Umbrella SaaS",
    plan: "enterprise",
    status: "provisioning",
    region: "ap-southeast-1",
    createdAt: "2024-11-30",
  },
];

export const serverHealth: ServerHealth[] = [
  {
    id: "srv-001",
    tenantId: "tenant-001",
    service: "api-gateway",
    status: "healthy",
    cpuPercent: 22,
    memoryPercent: 41,
    lastChecked: new Date().toISOString(),
  },
  {
    id: "srv-002",
    tenantId: "tenant-001",
    service: "worker-queue",
    status: "degraded",
    cpuPercent: 88,
    memoryPercent: 76,
    lastChecked: new Date().toISOString(),
  },
  {
    id: "srv-003",
    tenantId: "tenant-002",
    service: "api-gateway",
    status: "healthy",
    cpuPercent: 15,
    memoryPercent: 33,
    lastChecked: new Date().toISOString(),
  },
  {
    id: "srv-004",
    tenantId: "tenant-003",
    service: "api-gateway",
    status: "down",
    cpuPercent: 0,
    memoryPercent: 0,
    lastChecked: new Date().toISOString(),
  },
];

export const invoices: Invoice[] = [
  {
    id: "inv-001",
    tenantId: "tenant-001",
    amountUsd: 4800,
    dueDate: "2024-12-01",
    status: "overdue",
    description: "Enterprise plan - November 2024",
  },
  {
    id: "inv-002",
    tenantId: "tenant-002",
    amountUsd: 299,
    dueDate: "2024-12-15",
    status: "unpaid",
    description: "Pro plan - December 2024",
  },
  {
    id: "inv-003",
    tenantId: "tenant-003",
    amountUsd: 49,
    dueDate: "2024-11-01",
    status: "overdue",
    description: "Starter plan - November 2024",
  },
  {
    id: "inv-004",
    tenantId: "tenant-001",
    amountUsd: 4800,
    dueDate: "2025-01-01",
    status: "unpaid",
    description: "Enterprise plan - January 2025",
  },
  {
    id: "inv-005",
    tenantId: "tenant-002",
    amountUsd: 299,
    dueDate: "2024-11-15",
    status: "paid",
    description: "Pro plan - November 2024",
  },
];
