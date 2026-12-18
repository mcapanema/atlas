import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useForecast } from "@/api/forecasts";
import { jsonResponse, requestUrl } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import type { NetPace } from "@/lib/meaning";
import { ForecastSection } from "./ForecastSection";
import { whole } from "@/test/whole";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const forecast = (lastCompleted: string | null, over: object = {}) => ({
  window_start: "2026-09-06T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  remaining: 227,
  iterations: [],
  completion: {
    trials: 1000,
    p50_date: "2026-12-20T00:00:00Z",
    p75_date: "2026-12-28T00:00:00Z",
    p85_date: "2027-01-05T00:00:00Z",
    p95_date: "2027-01-20T00:00:00Z",
    outcomes: [
      { days: 15, trials: 200 },
      { days: 31, trials: 300 },
    ],
  },
  confidence: 0.82,
  last_completed_at: lastCompleted,
  ...over,
});

const accuracy = (evaluated: number, hit: number | null = 1) => ({
  evaluated,
  pending: 0,
  p50_hit_rate: hit,
  p85_hit_rate: hit,
  mean_abs_error_days: null,
});

// The page owns the one forecast query and hands it to the section.
function Harness({
  netNote,
  clears,
  ranged,
  netPace,
}: {
  netPace?: NetPace | null;
  netNote?: string | null;
  clears?: boolean | null;
  ranged?: boolean;
}) {
  const forecast = useForecast({ teamId: "t1" }, { filters: {} });
  return (
    <ForecastSection
      scope={{ teamId: "t1" }}
      filters={{}}
      forecast={forecast}
      netNote={netNote}
      clears={clears}
      ranged={ranged}
      netPace={netPace}
    />
  );
}

function show(
  f: object,
  acc: object,
  netNote?: string | null,
  clears?: boolean | null,
  ranged?: boolean,
  netPace?: NetPace | null,
  route = "/",
) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = requestUrl(input);
    if (url.startsWith("/api/forecasts/accuracy")) return jsonResponse(acc);
    if (url.startsWith("/api/forecasts")) {
      const asked = new URL(url, "http://x").searchParams.get("remaining");
      return jsonResponse(asked === null ? f : { ...f, remaining: Number(asked) });
    }
    if (url.startsWith("/api/metrics/history")) {
      return jsonResponse({
        window_start: "2026-09-06T00:00:00Z",
        window_end: "2026-12-05T00:00:00Z",
        days: [
          { day: "2026-12-03", todo: 0, in_progress: 5, done: 40 },
          { day: "2026-12-04", todo: 0, in_progress: 5, done: 42 },
          { day: "2026-12-05", ...today, done: 45 },
        ],
        buckets: [
          { start: "a", end: "2026-10-01T00:00:00Z", completed: 30 },
          { start: "b", end: "2026-11-01T00:00:00Z", completed: 12 },
        ],
        bucket_days: 7,
        data_as_of: ago(0),
      });
    }
    return jsonResponse({}, 404);
  });
  return renderWithClient(
    <Harness netNote={netNote} clears={clears} ranged={ranged} netPace={netPace} />,
    route,
  );
}

const PACE: NetPace = { weeks: 35, date: "~Aug 2027" };
const FAN_LABEL =
  "Completion forecast: items finished so far, then the remaining items' finish dates as P15–P85 and P5–P95 bands around the median path. The P50, P85 and P95 dates are listed above it.";

// The CFD's last day: what is open today, before the remaining rules narrow it.
let today = { todo: 0, in_progress: 5 };
afterEach(() => {
  vi.restoreAllMocks();
  today = { todo: 0, in_progress: 5 };
});

describe("ForecastSection", () => {
  it("says in a sentence which open items Remaining leaves out, and where that is set", async () => {
    today = { todo: 120, in_progress: 10 };
    show(
      { ...forecast(ago(2)), remaining: 23, counted_state_types: ["unstarted", "started"] },
      accuracy(12, 0.82),
    );
    const note = await screen.findByText(/^Counts 23 of 130 open items/);
    expect(note).toHaveTextContent(
      "Counts 23 of 130 open items. The team's Metric rules leave out the other 107: those in Triage and Backlog.",
    );
    expect(within(note).getByRole("link", { name: "Metric rules" })).toHaveAttribute(
      "href",
      "/metric-rules",
    );
  });

  it("says nothing is left out when Remaining counts every open item", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    await screen.findByText(whole("20 Dec 2026"));
    expect(screen.queryByText(/leave out/)).not.toBeInTheDocument();
  });

  it("says its basis once: completions, its own 90 days whatever the period, and freshness", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    expect(
      await screen.findByText(
        /^Based on 42 completions in the last 90 days, not the period above · synced \d\d:\d\d$/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/90-day basis/)).not.toBeInTheDocument();
  });

  it("defines Remaining and each finish date in the card's one popover, each by name", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    await screen.findByText("P50 finish");
    // One info button per card, not one per figure.
    expect(screen.queryByRole("button", { name: "About Remaining" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "About Completion forecast" }));
    const help = screen.getByRole("dialog", { name: "Completion forecast" });
    expect(help).toHaveTextContent(
      /Remaining: Items not yet done or canceled that the forecast counts/,
    );
    expect(help).toHaveTextContent(
      "P50 finish: Half the simulations finished by this date, if nothing new arrives.",
    );
    expect(within(help).getByText("P85 finish:")).toHaveClass("font-medium");
    expect(document.querySelector("dt[title]")).toBeNull();
  });

  it("warns above the dates when the forecast won't clear", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, false);
    const warning = await screen.findByText(
      "Won't clear at this pace. The dates below assume nothing new arrives.",
    );
    const p50 = screen.getByText("P50 finish");
    expect(warning.compareDocumentPosition(p50) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names the selected range's pace when ranged", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, false, true);
    expect(
      await screen.findByText(
        "Won't clear at the selected range's pace. The dates below assume nothing new arrives.",
      ),
    ).toBeInTheDocument();
  });

  it("does not warn when nothing remains", async () => {
    show(forecast(ago(2), { remaining: 0 }), accuracy(12, 0.82), null, false);
    await screen.findByText("P50 finish");
    expect(screen.queryByText(/Won't clear/)).not.toBeInTheDocument();
  });

  it("does not warn once a what-if of 0 is shown", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, false);
    expect(await screen.findByText(/Won't clear at this pace/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Assume remaining items"), { target: { value: "0" } });
    await screen.findByText(/Assuming 0 remaining items/);
    expect(screen.queryByText(/Won't clear/)).not.toBeInTheDocument();
  });

  it.each([true, null])("does not warn when clears is %s", async (clears) => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, clears);
    await screen.findByText("P50 finish");
    expect(screen.queryByText(/Won't clear at this pace/)).not.toBeInTheDocument();
  });

  it("shows the net note under the forecast date", async () => {
    show(
      forecast(ago(2)),
      accuracy(12, 0.82),
      "The backlog shrinks by about 6.0 a week net in this period.",
    );
    expect(
      await screen.findByText(
        "Assumes no new work. The backlog shrinks by about 6.0 a week net in this period.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the net-pace month as its own figure, the caveat said once in the verdict", async () => {
    show(
      forecast(ago(2)),
      accuracy(12, 0.82),
      "The backlog grows by about 2.0 a week net in this period.",
      true,
      false,
      PACE,
    );
    const month = await screen.findByText(whole("~Aug 2027"));
    expect(month.tagName).toBe("DD");
    expect(screen.getByText("Plan on (net pace)").closest("dl")).toContainElement(month);
    expect(screen.getByText("At this period's net pace, about 35 weeks")).toBeInTheDocument();
    // The verdict says the dates assume nothing new arrives; the dates and the net note don't repeat it.
    expect(screen.queryByText("if nothing new arrives")).not.toBeInTheDocument();
    expect(
      screen.getByText("The backlog grows by about 2.0 a week net in this period."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Assumes no new work/)).not.toBeInTheDocument();
  });

  it("leads with the date to plan on when work keeps arriving, before the dates", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, true, false, PACE);
    const lead = await screen.findByText(
      "Work keeps arriving, so plan on ~Aug 2027. The P85 date, 5 Jan 2027, holds only if nothing new arrives.",
    );
    const dl = screen.getByText("Plan on (net pace)").closest("dl")!;
    expect(lead.compareDocumentPosition(dl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names no plan-on date when arrivals don't threaten the P85 date", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    await screen.findByText(whole("5 Jan 2027"));
    expect(screen.queryByText(/plan on/)).not.toBeInTheDocument();
  });

  it("is the #forecast link target", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    const card = await screen.findByRole("region", { name: "Completion forecast" });
    expect(card).toHaveAttribute("id", "forecast");
    expect(card).toHaveClass("scroll-mt-16");
  });

  it("draws the forecast as a fan beside its dates, not folded away", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    const fan = await screen.findByRole("img", { name: FAN_LABEL });
    expect(fan.closest("details")).toBeNull();
    // The fan is one labelled image; its values reach a screen reader as a hidden table.
    expect(screen.getByRole("table", { name: FAN_LABEL }).parentElement).toHaveClass("sr-only");
  });

  it("leads the dates with the one to plan on, the percentiles together after it", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, true, false, PACE);
    const dl = (await screen.findByText("Plan on (net pace)")).closest("dl") as HTMLElement;
    const labels = [...dl.querySelectorAll("dt")].map((dt) => dt.textContent);
    expect(labels).toEqual([
      "Remaining",
      "Plan on (net pace)",
      "P50 finish",
      "P85 finish",
      "P95 finish",
    ]);
  });

  it("drops the net-pace figure under a what-if or with nothing remaining", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null, true, false, PACE);
    const input = await screen.findByLabelText("Assume remaining items");
    expect(screen.getByText("Plan on (net pace)")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "100" } });
    await waitFor(() => expect(screen.queryByText("Plan on (net pace)")).not.toBeInTheDocument());
    expect(screen.queryByText(whole("~Aug 2027"))).not.toBeInTheDocument();
  });

  it("shows no net-pace figure when nothing remains", async () => {
    show({ ...forecast(ago(2)), remaining: 0 }, accuracy(12, 0.82), null, true, false, PACE);
    await screen.findByText("Remaining");
    expect(screen.queryByText("Plan on (net pace)")).not.toBeInTheDocument();
  });

  it("shows no net note when nothing remains", async () => {
    show(
      { ...forecast(ago(2)), remaining: 0 },
      accuracy(12, 0.82),
      "Arrivals outpace completions.",
    );
    await screen.findByText("Remaining");
    expect(screen.queryByText(/Assumes no new work/)).not.toBeInTheDocument();
  });

  it("shows no net note when there is none", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82), null);
    await screen.findByText(whole("20 Dec 2026"));
    expect(screen.queryByText(/Assumes no new work/)).not.toBeInTheDocument();
  });

  it("shows dates, remaining count and evidence", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    expect(await screen.findByText(whole("20 Dec 2026"))).toBeInTheDocument();
    expect(screen.getByText(whole("5 Jan 2027"))).toBeInTheDocument();
    expect(screen.getByText(whole("20 Jan 2027"))).toBeInTheDocument();
    expect(screen.getByText("Remaining").closest("div")).toHaveTextContent("227");
    expect(screen.queryByText(/Low confidence/)).not.toBeInTheDocument();
    expect(screen.getByText(/Past forecasts within P85/)).toHaveTextContent(
      "Past forecasts within P85: 82% across 12 evaluated, close to the 85% expected.",
    );
  });

  it.each([
    [
      1,
      "100% across 12 evaluated, against 85% expected: the ranges run wide, so the dates are cautious.",
    ],
    [
      0.6,
      "60% across 12 evaluated, against 85% expected: past dates were too early, so allow more time.",
    ],
  ])("reads a hit rate of %s against the 85% expected", async (rate, text) => {
    show(forecast(ago(2)), accuracy(12, rate));
    expect(await screen.findByText(/Past forecasts within P85/)).toHaveTextContent(text);
  });

  it("ForecastSection shows low confidence when no completions in 21 days", async () => {
    show(forecast(ago(40)), accuracy(12, 0.9));
    expect(await screen.findByRole("note")).toHaveTextContent(
      "Low confidence: nothing was completed in the last 21 days",
    );
    // Low confidence hides the accuracy figure.
    expect(screen.queryByText(/Past forecasts within P85/)).not.toBeInTheDocument();
  });

  it("names a scope that never completed anything", async () => {
    show(forecast(null), accuracy(12));
    expect(await screen.findByRole("note")).toHaveTextContent("never completed an item");
  });

  it("ForecastSection hides accuracy percent below 5 evaluated forecasts", async () => {
    show(forecast(ago(1)), accuracy(1, 1));
    expect(await screen.findByRole("note")).toHaveTextContent(
      "Low confidence: only 1 past forecast has been checked against what happened, too few to judge (5 needed).",
    );
    expect(screen.queryByText(/evaluated — too few to judge/)).not.toBeInTheDocument();
    expect(screen.queryByText("100%")).not.toBeInTheDocument();
  });

  it("pluralises the evaluated count", async () => {
    show(forecast(ago(1)), accuracy(3));
    expect(await screen.findByRole("note")).toHaveTextContent(
      "only 3 past forecasts have been checked against what happened",
    );
  });

  it("reads the odds of finishing by a picked date", async () => {
    show(forecast(ago(1)), accuracy(0, null));
    const input = await screen.findByLabelText("Chance of finishing by");
    fireEvent.change(input, { target: { value: "2026-12-20" } });
    expect(await screen.findByText("82% of simulations finish by 20 Dec 2026")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.queryByText(/of simulations finish by/)).not.toBeInTheDocument();
  });

  it("says so when there is no history to forecast from", async () => {
    show(forecast(null, { completion: null, confidence: null }), accuracy(0, null));
    expect(await screen.findByText("Not enough delivery history to forecast.")).toBeInTheDocument();
  });

  describe("assume remaining items", () => {
    const forecastCalls = () =>
      vi
        .mocked(globalThis.fetch)
        .mock.calls.map(([u]) => requestUrl(u))
        .filter((u) => u.startsWith("/api/forecasts?"));

    afterEach(() => vi.useRealTimers());

    it("sends remaining after 400 ms, then drops it when cleared", async () => {
      show(forecast(ago(1)), accuracy(0, null));
      const input = await screen.findByLabelText("Assume remaining items");
      expect(input).not.toHaveAttribute("placeholder");
      expect(screen.getByText("Actual: 227")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Use actual" })).not.toBeInTheDocument();
      // Mounted and empty before any what-if, so its first announcement isn't lost.
      const live = document.querySelector("p[aria-live='polite']");
      expect(live).toBeInTheDocument();
      expect(live).toBeEmptyDOMElement();
      vi.useFakeTimers();
      fireEvent.change(input, { target: { value: "100" } });
      await act(() => vi.advanceTimersByTimeAsync(399));
      expect(forecastCalls().some((u) => u.includes("remaining=100"))).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(forecastCalls().some((u) => u.includes("remaining=100"))).toBe(true);
      await act(() => vi.advanceTimersByTimeAsync(50)); // let react-query notify
      vi.useRealTimers();
      expect(await screen.findByText("100")).toBeInTheDocument();
      fireEvent.change(input, { target: { value: "" } });
      await act(() => new Promise((r) => setTimeout(r, 450)));
      expect(await screen.findByText("227")).toBeInTheDocument();
      expect(screen.queryByText("100")).not.toBeInTheDocument();
    });

    it("opens a shared link with its what-if applied", async () => {
      show(forecast(ago(1)), accuracy(0, null), null, null, false, null, "/?assume=100");
      expect(
        await screen.findByText("Assuming 100 remaining items instead of 227."),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Assume remaining items")).toHaveValue(100);
    });

    it("marks Remaining as assumed and says so above the dates", async () => {
      show(forecast(ago(1)), accuracy(0, null), null, null, false, null, "/?assume=100");
      const note = await screen.findByText("Assuming 100 remaining items instead of 227.");
      const label = screen.getByText("Remaining (assumed)");
      expect(label.closest("dl")).toHaveTextContent("Actual: 227");
      expect(note.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("Use actual looks like a button, not text", async () => {
      show(forecast(ago(1)), accuracy(0, null), null, null, false, null, "/?assume=100");
      const reset = await screen.findByRole("button", { name: "Use actual" });
      expect(reset.className).toMatch(/border-border/);
    });

    it("shows a Use actual button that clears the what-if", async () => {
      show(forecast(ago(1)), accuracy(0, null));
      const input = await screen.findByLabelText("Assume remaining items");
      fireEvent.change(input, { target: { value: "100" } });
      fireEvent.click(await screen.findByRole("button", { name: "Use actual" }));
      expect(input).toHaveValue(null);
      expect(screen.queryByRole("button", { name: "Use actual" })).not.toBeInTheDocument();
    });

    it("carries the what-if into the target odds and says it is assumed", async () => {
      show(forecast(ago(1)), accuracy(0, null));
      fireEvent.change(await screen.findByLabelText("Chance of finishing by"), {
        target: { value: "2026-12-20" },
      });
      fireEvent.change(screen.getByLabelText("Assume remaining items"), {
        target: { value: "100" },
      });
      expect(
        await screen.findByText("Assuming 100 remaining items instead of 227."),
      ).toBeInTheDocument();
      expect(
        forecastCalls().some(
          (u) => u.includes("target_date=2026-12-20") && u.includes("remaining=100"),
        ),
      ).toBe(true);
    });

    it("ignores negative and fractional values", async () => {
      show(forecast(ago(1)), accuracy(0, null));
      const input = await screen.findByLabelText("Assume remaining items");
      for (const v of ["-3", "2.5"]) {
        fireEvent.change(input, { target: { value: v } });
        await act(() => new Promise((r) => setTimeout(r, 450)));
      }
      expect(forecastCalls().some((u) => u.includes("remaining="))).toBe(false);
    });
  });

  it("folds the what-if and the distribution, leaving the dates and evidence out", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    const summary = await screen.findByText("Explore the forecast");
    const details = summary.closest("details");
    expect(summary.tagName).toBe("SUMMARY");
    // inline-flex would drop the native disclosure triangle.
    expect(summary.className).not.toContain("inline-flex");
    expect(details).not.toHaveAttribute("open");
    expect(details).toContainElement(screen.getByLabelText("Chance of finishing by"));
    expect(details).toContainElement(screen.getByLabelText("Assume remaining items"));
    expect(details).toContainElement(screen.getByRole("img", { name: /Forecast finish dates/ }));
    expect(details).not.toContainElement(screen.getByText("P50 finish"));
    expect(details).not.toContainElement(screen.getByText(/^Based on /));
  });

  it("keeps the what-if's explanation and reset outside the fold", async () => {
    show(forecast(ago(2)), accuracy(12, 0.82));
    const input = await screen.findByLabelText("Assume remaining items");
    fireEvent.change(input, { target: { value: "100" } });
    const note = await screen.findByText("Assuming 100 remaining items instead of 227.");
    const details = note.closest("details");
    expect(details).toBeNull();
    const reset = screen.getByRole("button", { name: "Use actual" });
    expect(reset.closest("details")).toBeNull();
    expect(screen.getByText("Explore the forecast").closest("details")).not.toHaveAttribute("open");
  });
});
