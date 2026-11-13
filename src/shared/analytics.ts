export interface ActivityAnalytics {
  generatedAt: string;
  dataMode: "synthetic";
  source: "postgresql" | "documentdb";
  totalSessions: number;
  liveSessions: number;
  completedSessions: number;
  manualSessions: number;
  dispatchApprovedSessions: number;
  openGaps: number;
  latencySamples: number;
  latencyExceededSamples: number;
  averageProcessingMs: number | null;
  daily: { date: string; sessions: number; completed: number; manual: number }[];
}

export interface FabricConfiguration {
  status: "not-configured" | "configured";
  reportUrl?: string;
}

export interface AnalyticsResponse {
  activity: ActivityAnalytics;
  fabric: FabricConfiguration;
}
