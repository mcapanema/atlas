import type { AuthStatus, CurrentUser } from "@/api/auth";
import type {
  DeliveryHealth,
  DoraMetrics,
  DurationStats,
  FlowHistory,
  FlowMetrics,
} from "@/api/metrics";

export const healthFixture: DeliveryHealth = {
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  score: 82,
  band: "healthy",
  components: [
    {
      name: "predictability",
      score: 74,
      band: "healthy",
      reason:
        "69% of 40 items finished within 6d of working time (cycle p85 of the 90 days before)",
    },
    { name: "efficiency", score: 78, band: "healthy", reason: "flow efficiency 78%" },
    {
      name: "flow",
      score: 100,
      band: "healthy",
      reason: "completed 3 recently vs 2 in the prior half-window",
    },
    { name: "stability", score: 89, band: "healthy", reason: "WIP equals 1.4 weeks of throughput" },
    {
      name: "risk",
      score: 40,
      band: "warning",
      reason: "2 of 17 in-progress items blocked or aging past cycle p85",
    },
  ],
};

export const doraFixture: DoraMetrics = {
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  codebases: 1,
  min_sample: 5,
  deployments: 6,
  deploys_per_week: 1.4,
  deploy_frequency_band: "high",
  lead_time_median_seconds: 64800,
  lead_time_changes: 8,
  lead_time_band: "high",
  change_failure_rate: 0.25,
  failed_deployments: 2,
  finished_deployments: 8,
  change_failure_band: "low",
  restore_median_seconds: 7200,
  restores: 3,
  restore_band: null,
};

export const stats = (p50: number, p85: number): DurationStats => ({
  p50_seconds: p50,
  p75_seconds: p85,
  p85_seconds: p85,
  p95_seconds: p85,
  mean_seconds: p50,
});

export const flowMetricsFixture: FlowMetrics = {
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  completed: 24,
  wip: 9,
  lead_time: stats(259_200, 604_800),
  cycle_time: stats(86_400, 172_800),
  blocked_seconds: 7_200,
  flow_efficiency: 0.42,
  queue_time: stats(43_200, 86_400),
  touch_time: stats(21_600, 43_200),
};

export const flowHistoryFixture: FlowHistory = {
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  days: [
    { day: "2026-12-03", todo: 4, in_progress: 8, done: 20 },
    { day: "2026-12-04", todo: 4, in_progress: 10, done: 22 },
    { day: "2026-12-05", todo: 3, in_progress: 9, done: 24 },
  ],
  buckets: [
    { start: "2026-12-02T00:00:00Z", end: "2026-12-03T00:00:00Z", completed: 1 },
    { start: "2026-12-03T00:00:00Z", end: "2026-12-04T00:00:00Z", completed: 3 },
    { start: "2026-12-04T00:00:00Z", end: "2026-12-05T00:00:00Z", completed: 2 },
  ],
  bucket_days: 1,
  data_as_of: null,
};

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

export function authFixture(overrides: Partial<CurrentUser> = {}): AuthStatus {
  return {
    setup_required: false,
    user: {
      id: "55555555-5555-5555-5555-555555555555",
      email: "admin@atlas.local",
      name: "Admin",
      is_admin: true,
      created_at: "2026-10-31T00:00:00Z",
      ...overrides,
    },
  };
}
