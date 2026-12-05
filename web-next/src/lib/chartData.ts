export interface DailyFlowCount {
  day: string;
  todo: number;
  in_progress: number;
  done: number;
}

export interface ThroughputBucket {
  start: string;
  end: string;
  completed: number;
}

/** Bugs created and completed in one bucket — start exclusive, end inclusive. */
export interface BugBucket {
  start: string;
  end: string;
  created: number;
  completed: number;
}

export interface DurationBin {
  start_days: number;
  end_days: number;
  count: number;
}

export interface OutcomeBucket {
  days: number;
  trials: number;
}
