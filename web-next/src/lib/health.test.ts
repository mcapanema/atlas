import { describe, expect, it } from "vitest";

import type { DeliveryHealth } from "@/api/metrics";
import { healthFixture } from "@/test/fixtures";
import { componentHelp, componentLabel, isAtRisk, plainReason, weakestComponents } from "./health";

const health = healthFixture;
const withBand = (band: DeliveryHealth["band"]): DeliveryHealth => ({ ...health, band });

describe("isAtRisk", () => {
  it("flags warning and critical bands", () => {
    expect(isAtRisk(withBand("warning"))).toBe(true);
    expect(isAtRisk(withBand("critical"))).toBe(true);
  });

  it("leaves healthy, unscored, and not-yet-loaded teams alone", () => {
    expect(isAtRisk(withBand("healthy"))).toBe(false);
    expect(isAtRisk(withBand(null))).toBe(false);
    expect(isAtRisk(undefined)).toBe(false);
  });
});

describe("weakestComponents", () => {
  it("returns the lowest-scoring components first, capped at count", () => {
    // healthFixture: risk 40, predictability 74, efficiency 78, stability 89, flow 100.
    expect(weakestComponents(health, 2).map((component) => component.name)).toEqual([
      "risk",
      "predictability",
    ]);
  });

  it("leaves the health payload's own order untouched", () => {
    const before = health.components.map((component) => component.name);
    weakestComponents(health, 2);
    expect(health.components.map((component) => component.name)).toEqual(before);
  });

  it("returns nothing when health has no components", () => {
    expect(weakestComponents({ ...health, components: [] }, 2)).toEqual([]);
  });
});

describe("componentHelp", () => {
  it("defines every component the backend scores", () => {
    for (const name of ["predictability", "efficiency", "flow", "stability", "risk"]) {
      expect(componentHelp(name)).toMatch(/\w/);
    }
  });

  it("defines each in one short sentence that does not repeat its own name", () => {
    for (const name of ["predictability", "efficiency", "flow", "stability", "risk"]) {
      const text = componentHelp(name)!;
      expect(text.split(/\.\s/)).toHaveLength(1);
      expect(text.split(/\s+/).length).toBeLessThanOrEqual(30);
      expect(text.startsWith(componentLabel(name))).toBe(false);
    }
  });

  it("defines predictability as a hit rate against the usual cycle time, not a spread", () => {
    expect(componentHelp("predictability")).toMatch(/usual cycle time/);
    expect(componentHelp("predictability")).not.toMatch(/P95/);
  });

  it("measures stability as time to finish, as its reason line does, not weeks of throughput", () => {
    expect(componentHelp("stability")).toMatch(/time it takes to finish/);
    expect(componentHelp("stability")).not.toMatch(/weeks of throughput/);
  });

  it("has no definition for a name it doesn't know", () => {
    expect(componentHelp("cadence")).toBeUndefined();
  });
});

describe("plainReason", () => {
  it("health reasons say P85 in capitals", () => {
    expect(plainReason(health.components[0].reason)).toMatch(/P85 cycle time/);
    expect(
      plainReason("0 of 3 items finished within 2d (cycle p95 of the 30 days before)"),
    ).toMatch(/P95 cycle time/);
  });

  it("explains the service level in words, not as a cycle-percentile formula", () => {
    expect(
      plainReason(
        "72% of 21 items finished within 4d of working time (cycle p85 of the 90 days before)",
      ),
    ).toBe(
      "Of the 21 items finished in this period with a start, 72% took 4d of working time or less, the P85 cycle time of the 90 days before",
    );
  });

  it("names its cohort and window, so its count can sit below Throughput's", () => {
    expect(
      plainReason("94% of 32 items finished within 3d (cycle p85 of the 90 days before)"),
    ).toMatch(/^Of the 32 items finished in this period with a start, 94% took 3d or less/);
  });

  it("words the throughput trend as within this period", () => {
    expect(plainReason("completed 139 recently vs 158 in the prior half-window")).toBe(
      "12% fewer finished in this period's second half than its first (139 vs 158)",
    );
    expect(plainReason("completed 120 recently vs 100 in the prior half-window")).toBe(
      "20% more finished in this period's second half than its first (120 vs 100)",
    );
    expect(plainReason("completed 100 recently vs 100 in the prior half-window")).toBe(
      "As many finished in this period's second half as its first (100 vs 100)",
    );
    expect(plainReason("throughput grew from 0 to 12 in the recent half-window")).toBe(
      "Finished 12 in this period's second half, none in its first",
    );
    expect(componentLabel("flow")).toBe("Pace not slowing");
    expect(componentLabel("stability")).toBe("WIP not piling up");
    expect(componentLabel("risk")).toBe("Work not stuck");
    expect(plainReason("no items blocked")).toBe("No items blocked");
  });

  it("states work in progress the way the diagram does, naming its own pace", () => {
    const pace = " (completions per day over the period)";
    expect(plainReason("WIP equals 0.2 weeks of throughput")).toBe(
      `About 1 day of work in progress at this pace${pace}`,
    );
    expect(plainReason("WIP equals 0.24 weeks of throughput")).toBe(
      `About 2 days of work in progress at this pace${pace}`,
    );
    expect(plainReason("WIP equals 1.4 weeks of throughput")).toBe(
      `About 1.4 weeks of work in progress at this pace${pace}`,
    );
    expect(plainReason("WIP equals 12.4 weeks of throughput")).toBe(
      `About 12 weeks of work in progress at this pace${pace}`,
    );
  });

  it("says there is no work in progress for a zero load", () => {
    expect(plainReason("WIP equals 0.00 weeks of throughput")).toBe("No work in progress");
  });

  it("says what the risk limit means instead of naming a percentile", () => {
    expect(plainReason("2 of 17 in-progress items blocked or aging past cycle p85")).toBe(
      "2 of 17 in-progress items are blocked or older than 85% of recent cycle times",
    );
  });

  it("leaves reasons without a percentile alone", () => {
    expect(plainReason("flow efficiency 78%")).toBe("Flow efficiency 78%");
  });
});
