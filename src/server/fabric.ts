import { z } from "zod";
import type { FabricConfiguration } from "../shared/analytics.js";

export const loadFabricConfiguration = (): FabricConfiguration => {
  const workspaceId = process.env.FABRIC_WORKSPACE_ID || undefined;
  const reportId = process.env.FABRIC_REPORT_ID || undefined;
  const tenantId = process.env.FABRIC_TENANT_ID || undefined;
  if (!workspaceId && !reportId && !tenantId) return { status: "not-configured" };
  const configured = z.object({
    workspaceId: z.uuid(), reportId: z.uuid(), tenantId: z.uuid()
  }).safeParse({ workspaceId, reportId, tenantId });
  if (!configured.success) {
    throw new Error("Configure FABRIC_WORKSPACE_ID, FABRIC_REPORT_ID and FABRIC_TENANT_ID together using valid UUIDs.");
  }
  const params = new URLSearchParams({
    reportId: configured.data.reportId, groupId: configured.data.workspaceId,
    ctid: configured.data.tenantId, autoAuth: "true"
  });
  return { status: "configured", reportUrl: `https://app.powerbi.com/reportEmbed?${params}` };
};
