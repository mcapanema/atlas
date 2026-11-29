import { vi } from "vitest";

import type { AuthStatus, CurrentUser } from "../api/auth";

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const metricsFixture = {
  window_start: "2026-06-10T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
  completed: 4,
  wip: 2,
  lead_time: {
    p50_seconds: 172800,
    p75_seconds: 259200,
    p85_seconds: 345600,
    p95_seconds: 432000,
    mean_seconds: 216000,
  },
  cycle_time: {
    p50_seconds: 86400,
    p75_seconds: 172800,
    p85_seconds: 259200,
    p95_seconds: 345600,
    mean_seconds: 129600,
  },
  blocked_seconds: 0,
  flow_efficiency: 0.75,
  queue_time: {
    p50_seconds: 129600,
    p75_seconds: 172800,
    p85_seconds: 216000,
    p95_seconds: 259200,
    mean_seconds: 151200,
  },
  touch_time: {
    p50_seconds: 43200,
    p75_seconds: 86400,
    p85_seconds: 129600,
    p95_seconds: 172800,
    mean_seconds: 64800,
  },
};

export const historyFixture = {
  window_start: "2026-04-11T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
  days: [
    { day: "2026-07-09", todo: 2, in_progress: 2, done: 3 },
    { day: "2026-07-10", todo: 1, in_progress: 2, done: 4 },
  ],
  buckets: [
    { start: "2026-06-26T00:00:00Z", end: "2026-07-03T00:00:00Z", completed: 2 },
    { start: "2026-07-03T00:00:00Z", end: "2026-07-10T00:00:00Z", completed: 4 },
  ],
  bucket_days: 7,
  data_as_of: "2026-07-10T00:00:00Z",
};

export const distributionFixture = {
  window_start: "2026-04-11T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
  bins: [
    { start_days: 0, end_days: 1, count: 0 },
    { start_days: 1, end_days: 2, count: 2 },
    { start_days: 2, end_days: 3, count: 1 },
  ],
  p50_seconds: 129600,
  p85_seconds: 190080,
};

export const forecastFixture = {
  window_start: "2026-04-11T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
  remaining: 12,
  iterations: [] as string[],
  last_completed_at: "2026-07-08T12:00:00Z",
  completion: {
    trials: 2000,
    p50_date: "2026-07-22T00:00:00Z",
    p75_date: "2026-07-26T00:00:00Z",
    p85_date: "2026-07-29T00:00:00Z",
    p95_date: "2026-08-04T00:00:00Z",
    outcomes: [
      { days: 10, trials: 400 },
      { days: 12, trials: 1200 },
      { days: 19, trials: 400 },
    ],
  },
  confidence: null,
};

export const statesFixture = ["backlog", "in_progress", "done", "trash"];

export const teamFixture = {
  id: "22222222-2222-2222-2222-222222222222",
  organization_id: "33333333-3333-3333-3333-333333333333",
  name: "Platform",
  external_id: null,
  source: null,
  created_at: "2026-07-01T00:00:00Z",
  has_custom_rules: false,
  sprint_length_days: 14,
};

export const snapshotsFixture = [
  {
    captured_on: "2026-07-09",
    window_days: 30,
    completed: 3,
    wip: 2,
    lead_time_p50_seconds: 172800,
    lead_time_p85_seconds: 345600,
    cycle_time_p50_seconds: 86400,
    cycle_time_p85_seconds: 259200,
    blocked_seconds: 0,
    flow_efficiency: 0.8,
  },
  {
    captured_on: "2026-07-10",
    window_days: 30,
    completed: 4,
    wip: 2,
    lead_time_p50_seconds: 172800,
    lead_time_p85_seconds: 432000,
    cycle_time_p50_seconds: 86400,
    cycle_time_p85_seconds: 259200,
    blocked_seconds: 3600,
    flow_efficiency: 0.75,
  },
];

export const accuracyFixture = {
  evaluated: 4,
  pending: 1,
  p50_hit_rate: 0.5,
  // 0.9 (not 0.75) so tests can findByText("90%") without colliding with
  // metricsFixture.flow_efficiency's rendered "75%".
  p85_hit_rate: 0.9,
  mean_abs_error_days: 2.5,
};

export const agingWipFixture = {
  now: "2026-07-10T00:00:00Z",
  cycle_time_percentile_seconds: 259200,
  cycle_time_median_seconds: 86400,
  percentile: 85,
  history_days: 90,
  items: [
    {
      work_item_id: "44444444-4444-4444-4444-444444444444",
      title: "Stuck item",
      state: "in_progress",
      age_seconds: 518400,
      over_percentile: true,
      assignee: "Ada Lovelace",
      blocked: false,
      over_median: true,
      type: "task",
    },
  ],
};

export const stateTimesFixture = {
  window_start: "2026-06-10T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
  measured: 6,
  min_sample: 5,
  states: [
    {
      state: "In Review",
      total_seconds: 691200,
      share: 0.73,
      median_seconds: 172800,
      items: 6,
      queue: 4,
      wait_state: true,
      team: null,
    },
    {
      state: "In Progress",
      total_seconds: 259200,
      share: 0.27,
      median_seconds: 43200,
      items: 6,
      queue: 2,
      wait_state: false,
      team: null,
    },
  ],
  bottleneck: "In Review",
  bottleneck_team: null,
};

export const healthFixture = {
  window_start: "2026-06-10T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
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
      score: 70,
      band: "healthy",
      reason: "1 of 2 in-progress items blocked or aging past cycle p85",
    },
  ],
};

export const doraFixture = {
  window_start: "2026-06-10T00:00:00Z",
  window_end: "2026-07-10T00:00:00Z",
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
  restore_band: "high",
};

const fixRow = (fixed: number, open: number) => ({
  fixed,
  median_seconds: fixed > 0 ? 172800 : null,
  open,
  oldest_open_seconds: open > 0 ? 432000 : null,
});

/** A `/api/metrics/bugs` body in the ok state; override fields per test. */
export function bugMetricsFixture(overrides: Record<string, unknown> = {}) {
  return {
    state: "ok",
    bug_labels: ["bug"],
    window_start: "2026-06-10T00:00:00Z",
    window_end: "2026-07-10T00:00:00Z",
    bucket_days: 7,
    buckets: [
      { start: "2026-06-26T00:00:00Z", end: "2026-07-03T00:00:00Z", created: 8, completed: 14 },
      { start: "2026-07-03T00:00:00Z", end: "2026-07-10T00:00:00Z", created: 6, completed: 16 },
    ],
    // Consistent counts: 14 / 45 = 0.31 and 30 / 75 = 40%, neither of which
    // collides with metricsFixture's rendered figures.
    created: 14,
    completed: 30,
    non_bug_completed: 45,
    all_completed: 75,
    per_item: 0.31,
    share: 0.4,
    min_sample: 5,
    all_bugs: fixRow(30, 6),
    priorities: [
      { priority: "urgent", ...fixRow(2, 1) },
      { priority: "high", ...fixRow(20, 2) },
      { priority: "medium", ...fixRow(8, 2) },
      { priority: "low", ...fixRow(0, 0) },
      { priority: "none", ...fixRow(0, 1) },
    ],
    unknown_priority: 0,
    data_as_of: "2026-07-09T22:00:00Z",
    ...overrides,
  };
}

/** A `/api/metrics/overview` body built from the per-concept fixtures. */
export function overviewFixture(overrides: Record<string, unknown> = {}) {
  return {
    metrics: metricsFixture,
    health: healthFixture,
    accuracy: accuracyFixture,
    snapshots: snapshotsFixture,
    ...overrides,
  };
}

export function mockMetricsFetch(extraRoutes: Record<string, unknown> = {}) {
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = requestUrl(input);
    for (const [prefix, body] of Object.entries(extraRoutes)) {
      if (url.startsWith(prefix)) return Promise.resolve(jsonResponse(body));
    }
    if (url.startsWith("/api/work-items/states")) {
      return Promise.resolve(jsonResponse(statesFixture));
    }
    if (url.startsWith("/api/metrics/overview")) {
      return Promise.resolve(jsonResponse(overviewFixture()));
    }
    if (url.startsWith("/api/metrics/snapshots")) {
      return Promise.resolve(jsonResponse(snapshotsFixture));
    }
    if (url.startsWith("/api/forecasts/accuracy")) {
      return Promise.resolve(jsonResponse(accuracyFixture));
    }
    if (url.startsWith("/api/metrics/aging-wip")) {
      return Promise.resolve(jsonResponse(agingWipFixture));
    }
    if (url.startsWith("/api/metrics/state-times")) {
      return Promise.resolve(jsonResponse(stateTimesFixture));
    }
    if (url.startsWith("/api/metrics/dora")) {
      return Promise.resolve(jsonResponse(doraFixture));
    }
    if (url.startsWith("/api/metrics/bugs")) {
      return Promise.resolve(jsonResponse(bugMetricsFixture()));
    }
    if (url.startsWith("/api/metrics/health")) {
      return Promise.resolve(jsonResponse(healthFixture));
    }
    if (url.startsWith("/api/metrics/lead-time-distribution")) {
      return Promise.resolve(jsonResponse(distributionFixture));
    }
    if (url.startsWith("/api/metrics/history")) {
      return Promise.resolve(jsonResponse(historyFixture));
    }
    if (url.startsWith("/api/forecasts")) {
      return Promise.resolve(jsonResponse(forecastFixture));
    }
    if (url.startsWith("/api/metrics")) {
      return Promise.resolve(jsonResponse(metricsFixture));
    }
    return Promise.reject(new Error(`Unexpected fetch: ${url}`));
  });
}

/**
 * The URL a fetch mock was called with. Plain string coercion happens to work
 * for the string URLs the app passes today, but yields "[object Request]" the
 * day a caller passes a Request — which is why typed lint forbids it.
 */
export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

/** A stored advice/meeting-prep run; add `advice`/`prep` for its payload. */
export function runFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "run-1",
    status: "succeeded",
    requested_at: "2026-07-12T00:00:00Z",
    finished_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    error: null,
    ...overrides,
  };
}

/** A `/api/auth/session` body: a signed-in admin unless overridden. */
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
