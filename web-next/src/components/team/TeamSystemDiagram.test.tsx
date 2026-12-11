import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ApiError } from "@/api/client";
import { REMAINING_SHORT } from "../../lib/meaning";
import type { StageReading, TeamSystem } from "../../lib/teamSystem";
import { TeamSystemDiagram } from "./TeamSystemDiagram";
import { whole } from "@/test/whole";

const stage = (state: string, over: Partial<StageReading> = {}): StageReading => ({
  state,
  wip: 3,
  medianSeconds: 93_600,
  share: 0.25,
  isWait: false,
  isBottleneck: false,
  items: 40,
  ...over,
});

const base: TeamSystem = {
  arrivalsPerWeek: 70,
  completionsPerWeek: 72,
  finishedPerWeek: 72,
  bugShare: 0.19,
  bugSpike: null,
  stages: [stage("To do", { isWait: true }), stage("In Review", { isBottleneck: true })],
  bottleneck: "In Review",
  split: null,
  forecastP85: "2027-02-02",
  forecastRemaining: 227,
  wip: 6,
  forecastBasisDays: 90,
  minSample: 5,
};

const items = () =>
  within(screen.getByRole("list", { name: /how work moves/i })).getAllByRole("listitem");

it("sets a node's basis only from sm up, so phones stack compact nodes", () => {
  render(<TeamSystemDiagram system={base} />);
  for (const li of items().slice(0, -1)) {
    expect(li).toHaveClass("sm:basis-40");
    expect(li).not.toHaveClass("basis-40");
  }
});

it("lets a node's badge wrap inside the card instead of running past its edge", () => {
  render(<TeamSystemDiagram system={base} />);
  const badge = screen.getByText("Bottleneck");
  expect(badge).toHaveClass("max-w-full", "h-auto", "whitespace-normal", "rounded-md");
  expect(badge).not.toHaveClass("whitespace-nowrap", "h-5");
});

describe("TeamSystemDiagram", () => {
  it("lists arrivals, every stage, completions and forecast in order", () => {
    render(<TeamSystemDiagram system={base} />);
    const text = items().map((li) => li.textContent ?? "");
    expect(text).toHaveLength(5);
    expect(text[0]).toContain("Arrivals");
    expect(text[0]).toContain("70");
    expect(text[1]).toContain("To do");
    expect(text[2]).toContain("In Review");
    expect(text[3]).toContain("Completions");
    expect(text[4]).toContain("P85 finish");
    expect(text[4]).toContain("2 Feb 2027");
  });

  it("shows each stage's share as its figure and badges the bottleneck in the watch tone", () => {
    const { container } = render(
      <TeamSystemDiagram
        system={{
          ...base,
          stages: [stage("In Review", { share: 0.39, isBottleneck: true })],
        }}
      />,
    );
    expect(items()[1]).toHaveTextContent("39%");
    expect(screen.getByText("Bottleneck").className).toContain("text-status-watch");
    expect(container.innerHTML).not.toContain("ring-primary");
  });

  it("drops the captions the headline already says", () => {
    render(
      <TeamSystemDiagram
        system={{
          ...base,
          bottleneck: null,
          split: ["In Progress", "In Review"],
          bugSpike: "Bug inflow in the period's last week was 4× the earlier weeks' average",
        }}
      />,
    );
    expect(screen.queryByText(/split the in-progress time \(/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bug inflow/)).not.toBeInTheDocument();
  });

  it("notes a stage resting on too few items", () => {
    render(
      <TeamSystemDiagram
        system={{ ...base, stages: [stage("Blocked", { items: 1 }), stage("In Review")] }}
      />,
    );
    expect(items()[1]).toHaveTextContent("Too few items (1 of 5)");
    expect(items()[2]).not.toHaveTextContent("Too few items");
  });

  it("a stage with too few items keeps only its count, not a share or typical time", () => {
    render(
      <TeamSystemDiagram
        system={{ ...base, stages: [stage("Waiting", { items: 1, wip: 2 }), stage("In Review")] }}
      />,
    );
    const thin = items()[1];
    expect(thin).toHaveTextContent("2 here now");
    expect(thin).toHaveTextContent("Too few items (1 of 5)");
    expect(thin).not.toHaveTextContent("%");
    expect(thin).not.toHaveTextContent("typical");
    // A dash holds the figure slot, so the row keeps one shape; it is not read out.
    const dash = within(thin).getByText("—");
    expect(dash).toHaveAttribute("aria-hidden");
    expect(dash.closest(".figure")).not.toBeNull();
    expect(items()[2]).toHaveTextContent("25%");
  });

  it("a bottleneck keeps its share even on few items", () => {
    render(
      <TeamSystemDiagram
        system={{ ...base, stages: [stage("Review", { items: 2, isBottleneck: true })] }}
      />,
    );
    expect(items()[1]).toHaveTextContent("25%");
  });

  it("has a heading and an unplaced-items sentence a reader can parse", () => {
    render(<TeamSystemDiagram system={{ ...base, wip: 17, stages: [stage("A", { wip: 13 })] }} />);
    expect(screen.getByRole("heading", { name: "How work moves" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "4 of the 17 items in progress have no state history, so no stage shows them.",
      ),
    ).toBeInTheDocument();
  });

  it("marks the bottleneck with text", () => {
    render(<TeamSystemDiagram system={base} />);
    const marked = items().filter((li) => li.textContent?.includes("Bottleneck"));
    expect(marked).toHaveLength(1);
    expect(marked[0]?.textContent).toContain("In Review");
  });

  it("leaves work-in-progress load to Health", () => {
    render(<TeamSystemDiagram system={base} />);
    expect(screen.queryByText(/of work in progress/)).not.toBeInTheDocument();
  });

  it("shows Not available for a null forecast and null arrivals", () => {
    render(<TeamSystemDiagram system={{ ...base, forecastP85: null, arrivalsPerWeek: null }} />);
    expect(screen.getAllByText(/^Not available\./)).toHaveLength(2);
  });

  it("renders a negative arrival rate honestly", () => {
    render(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: -3 }} />);
    expect(items()[0]?.textContent).toContain("−3");
  });

  it("TeamSystemDiagram renders every state for a 9-state workflow", () => {
    const names = Array.from(
      { length: 9 },
      (_, i) => `Waiting for a very long stage name ${i + 1}`,
    );
    render(
      <TeamSystemDiagram
        system={{ ...base, stages: names.map((n) => stage(n)), bottleneck: null }}
      />,
    );
    expect(items()).toHaveLength(9 + 3);
    for (const n of names) expect(screen.getByText(n)).toBeInTheDocument();
    expect(screen.queryByText("Bottleneck")).not.toBeInTheDocument();
  });

  it("leaves the forecast's basis to the card the node links to: it is said once", () => {
    render(<TeamSystemDiagram system={base} />);
    expect(items()[4]?.textContent).not.toContain("based on the last 90 days");
    expect(within(items()[4]).getByRole("link", { name: "Forecast details" })).toHaveAttribute(
      "href",
      "#forecast",
    );
  });

  it("says why stage counts add up to less than the work in progress", () => {
    const { rerender } = render(<TeamSystemDiagram system={{ ...base, wip: 17 }} />);
    expect(
      screen.getByText(/11 of the 17 items in progress have no state history/),
    ).toBeInTheDocument();
    rerender(<TeamSystemDiagram system={base} />);
    expect(screen.queryByText(/items in progress/)).not.toBeInTheDocument();
  });

  it("does not claim a mismatch when stages place more than the work in progress, or none exist", () => {
    const { rerender } = render(<TeamSystemDiagram system={{ ...base, wip: 5 }} />);
    expect(screen.queryByText(/items in progress/)).not.toBeInTheDocument();
    rerender(<TeamSystemDiagram system={{ ...base, stages: [], wip: 17 }} />);
    expect(screen.queryByText(/items in progress/)).not.toBeInTheDocument();
  });

  it("explains an unforecastable team with the forecast section's wording", () => {
    render(<TeamSystemDiagram system={{ ...base, forecastP85: null, forecastRemaining: 4 }} />);
    expect(
      screen.getByText("Not available. Not enough delivery history to forecast."),
    ).toBeVisible();
  });

  it("not available says why in the open", () => {
    render(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: null }} />);
    expect(
      screen.getByText("Not available. Too few days of history in this window."),
    ).toBeVisible();
  });

  it("the forecast definition opens by keyboard", async () => {
    const user = userEvent.setup();
    render(<TeamSystemDiagram system={base} />);
    const button = screen.getByRole("button", { name: "About P85 finish" });
    for (let i = 0; i < 20 && document.activeElement !== button; i++) await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByText(REMAINING_SHORT)).toBeVisible();
    expect(screen.getByText("85% of simulations finished by then.")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByText(REMAINING_SHORT)).toBeNull();
    expect(button).toHaveFocus();
  });

  it("shows the bug share caption only when bugShare is not null", () => {
    const { rerender } = render(<TeamSystemDiagram system={base} />);
    expect(screen.getByText("19% of completed work was bugs")).toBeInTheDocument();
    rerender(<TeamSystemDiagram system={{ ...base, bugShare: null }} />);
    expect(screen.queryByText(/was bugs/)).not.toBeInTheDocument();
  });

  it("wraps long unbreakable state names", () => {
    const long = "Waiting-for-QA-sign-off-by-vendor-team";
    render(<TeamSystemDiagram system={{ ...base, stages: [stage(long)], bottleneck: null }} />);
    const label = screen.getByText(long);
    expect(label.className).toContain("wrap-anywhere");
    expect(label.closest("li")?.className).toContain("min-w-0");
  });

  it("shows small rates with one decimal and no negative zero", () => {
    const { rerender } = render(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: 0.4 }} />);
    expect(items()[0]?.textContent).toContain("0.4");
    rerender(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: -0.3 }} />);
    expect(items()[0]?.textContent).toContain("−0.3");
    rerender(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: -0.01 }} />);
    expect(items()[0]?.textContent).not.toContain("−");
    rerender(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: 12.6 }} />);
    expect(items()[0]?.textContent).toContain("13");
  });

  it("shows Not available for a malformed forecast date", () => {
    render(<TeamSystemDiagram system={{ ...base, forecastP85: "not-a-date" }} />);
    expect(screen.getByText(/^Not available\./)).toBeInTheDocument();
  });

  it("notes reopened work on negative rates, with an honest note on negative completions", () => {
    render(<TeamSystemDiagram system={{ ...base, arrivalsPerWeek: -3, completionsPerWeek: -2 }} />);
    expect(items()[0]?.textContent).toContain("net of reopened work");
    const done = items().find((li) => li.textContent?.includes("Completions"));
    expect(done?.textContent).toContain("more items left Done than entered it");
  });

  it("leads Completions with Throughput's count, and gives the net-of-reopened rate only when it differs", () => {
    render(<TeamSystemDiagram system={{ ...base, finishedPerWeek: 33, completionsPerWeek: 32 }} />);
    const done = items().find((li) => li.textContent?.includes("Completions"));
    expect(done?.textContent).toContain("33 a week");
    expect(done?.textContent).toContain("32 a week net of reopened work");
    cleanup();
    render(
      <TeamSystemDiagram system={{ ...base, finishedPerWeek: 72, completionsPerWeek: 72.2 }} />,
    );
    const same = items().find((li) => li.textContent?.includes("Completions"));
    expect(same?.textContent).not.toContain("net of reopened");
  });

  it("marks the list explicitly for assistive tech", () => {
    render(<TeamSystemDiagram system={base} />);
    expect(screen.getByRole("list", { name: /how work moves/i })).toHaveAttribute("role", "list");
  });

  it("shows how many items the forecast counts, and leaves the odds to the forecast card", () => {
    render(<TeamSystemDiagram system={base} />);
    const node = items().at(-1)!;
    expect(within(node).getByText("227 remaining items")).toBeInTheDocument();
    expect(node.textContent).not.toContain("85% chance");
  });

  it("says what each node's figure means", () => {
    render(<TeamSystemDiagram system={base} />);
    const text = items().map((li) => li.textContent ?? "");
    expect(text[0]).toContain("70 a week");
    expect(text[0]).toContain("New work coming in, average week in this period.");
    expect(text[1]).toContain("1d 2htypical wait here · 25% of in-progress time · 3 here now");
    expect(text[2]).toContain("1d 2htypical time here · 25% of in-progress time · 3 here now");
    expect(text[3]).toContain("72 a week");
    expect(text[3]).toContain("Work finished, average week in this period: Throughput's count.");
  });

  it("counts stage items at the range end under a custom range", () => {
    render(<TeamSystemDiagram system={base} rangeEnd="2026-12-01" />);
    const text = items().map((li) => li.textContent ?? "");
    expect(text[2]).toContain(
      "1d 2htypical time here · 25% of in-progress time · 3 here at range end",
    );
    expect(text[2]).not.toContain("here now");
  });

  it("says the diagram shows the range end and the forecast today", () => {
    const line = "Stages as of 1 Dec 2026, the range's last day. The forecast is as of today.";
    const { rerender } = render(<TeamSystemDiagram system={base} rangeEnd="2026-12-01" />);
    expect(screen.getByText(line)).toBeVisible();
    rerender(<TeamSystemDiagram system={base} />);
    expect(screen.queryByText(line)).toBeNull();
  });

  it("says nothing remains instead of showing a date", () => {
    render(<TeamSystemDiagram system={{ ...base, forecastRemaining: 0 }} />);
    const node = items().find((li) => li.textContent?.includes("P85 finish"));
    expect(node?.textContent).toContain("Nothing remaining");
    expect(node?.textContent).not.toContain("2027");
  });

  it("gives an honest reason when the forecast failed to load", () => {
    render(<TeamSystemDiagram system={{ ...base, forecastP85: null, forecastRemaining: null }} />);
    expect(screen.getByText(/^Not available\./)).toBeInTheDocument();
  });

  it("flags a low-confidence forecast with a badge", () => {
    render(
      <TeamSystemDiagram system={base} confidence={{ level: "low", reasons: ["few-evaluated"] }} />,
    );
    expect(within(items()[4]).getByText("Low confidence")).toBeInTheDocument();
  });

  it("puts no confidence badge on a forecast that is not available", () => {
    const noDate = { ...base, forecastP85: null, forecastRemaining: 4 };
    render(
      <TeamSystemDiagram
        system={noDate}
        confidence={{ level: "low", reasons: ["few-evaluated"] }}
      />,
    );
    expect(screen.getByText(/^Not available\./)).toBeInTheDocument();
    expect(screen.queryByText("Low confidence")).not.toBeInTheDocument();
  });

  it("shows no badge when confidence is ok or unknown", () => {
    const { rerender } = render(<TeamSystemDiagram system={base} confidence={{ level: "ok" }} />);
    expect(screen.queryByText("Low confidence")).not.toBeInTheDocument();
    rerender(<TeamSystemDiagram system={base} />);
    expect(screen.queryByText("Low confidence")).not.toBeInTheDocument();
  });
});

const PACE = { weeks: 35, date: "~Aug 2027" };

it("a near-tie leads with the date to plan on, P85 under it with its condition", () => {
  const sys = { ...base, forecastRemaining: 225, arrivalsPerWeek: 64, completionsPerWeek: 70.5 };
  render(<TeamSystemDiagram system={sys} netPace={PACE} />);
  const node = items()[4];
  // The largest date is the one to repeat in an update, not the no-new-work P85.
  expect(within(node).getByText("Plan on")).toBeInTheDocument();
  expect(within(node).getByText(whole("~Aug 2027"))).toHaveClass("figure");
  expect(within(node).getByText("P85 2 Feb 2027 if nothing new arrives")).toBeInTheDocument();
  expect(node.textContent?.match(/if nothing new arrives/g)).toHaveLength(1);
  expect(within(node).getByText("225 remaining items")).toBeInTheDocument();
});

it("won't clear, nothing remaining or failed: no net-pace figure", () => {
  const { rerender } = render(
    <TeamSystemDiagram
      system={{ ...base, arrivalsPerWeek: 80, completionsPerWeek: 72 }}
      netPace={PACE}
    />,
  );
  expect(items()[4].textContent).not.toContain("~Aug 2027");
  rerender(<TeamSystemDiagram system={{ ...base, forecastRemaining: 0 }} netPace={PACE} />);
  expect(items()[4].textContent).not.toContain("~Aug 2027");
  rerender(
    <TeamSystemDiagram
      system={base}
      netPace={PACE}
      forecastFailure={{ error: new ApiError("boom", 500), retry: () => {} }}
    />,
  );
  expect(items()[4].textContent).not.toContain("~Aug 2027");
});

it("says its date is for the actual backlog while the details show a what-if", () => {
  const { rerender } = render(<TeamSystemDiagram system={base} whatIf={60} />);
  expect(items()[4]).toHaveTextContent("For the actual 227 items. Forecast details assumes 60.");
  rerender(<TeamSystemDiagram system={base} />);
  expect(items()[4]).not.toHaveTextContent("Forecast details assumes");
});

it("the diagram's forecast links to its details", () => {
  const sys = { ...base, arrivalsPerWeek: 63, completionsPerWeek: 69 };
  render(<TeamSystemDiagram system={sys} />);
  const node = items()[4];
  const details = within(node).getByRole("link", { name: "Forecast details" });
  expect(details).toHaveAttribute("href", "#forecast");
  expect(details).toHaveClass("link");
  expect(within(node).queryByText("Assumes no new work")).not.toBeInTheDocument();
  expect(node.textContent).not.toContain("shrinks by about");
  expect(within(node).queryByText("Low confidence")).not.toBeInTheDocument();
});

it("keeps the Low confidence badge on the forecast", () => {
  const sys = { ...base, arrivalsPerWeek: 63, completionsPerWeek: 69 };
  render(
    <TeamSystemDiagram system={sys} confidence={{ level: "low", reasons: ["no-completions"] }} />,
  );
  expect(within(items()[4]).getByText("Low confidence")).toBeInTheDocument();
});

it("links to the details only where a date or verdict is shown", () => {
  const { rerender } = render(<TeamSystemDiagram system={{ ...base, forecastRemaining: 0 }} />);
  expect(screen.queryByRole("link", { name: "Forecast details" })).not.toBeInTheDocument();
  rerender(<TeamSystemDiagram system={{ ...base, forecastP85: null }} />);
  expect(screen.queryByRole("link", { name: "Forecast details" })).not.toBeInTheDocument();
  rerender(
    <TeamSystemDiagram
      system={base}
      forecastFailure={{ error: new Error("x"), retry: () => {} }}
    />,
  );
  expect(screen.queryByRole("link", { name: "Forecast details" })).not.toBeInTheDocument();
});

it("a failed part offers Try again", () => {
  render(
    <TeamSystemDiagram system={base} bugsFailure={{ error: new Error("x"), retry: () => {} }} />,
  );
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
});

it("says why an inline part failed", () => {
  render(
    <TeamSystemDiagram
      system={base}
      forecastFailure={{ error: new ApiError("boom", 500), retry: () => {} }}
      bugsFailure={{ error: new TypeError("net"), retry: () => {} }}
    />,
  );
  expect(items()[4].textContent).toContain("Couldn't load. Server error.");
  expect(screen.getByText("Bug share").parentElement?.textContent).toContain(
    "Couldn't load. Can't reach Atlas.",
  );
  expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(2);
});

it("shows no cause for an unknown failure", () => {
  render(
    <TeamSystemDiagram
      system={base}
      forecastFailure={{ error: new Error("x"), retry: () => {} }}
    />,
  );
  expect(screen.getByText("Couldn't load.")).toBeInTheDocument();
});

it("leads with won't-clear when the backlog isn't shrinking", () => {
  render(
    <TeamSystemDiagram
      system={{ ...base, arrivalsPerWeek: 53, completionsPerWeek: 53, forecastP85: "2027-01-12" }}
    />,
  );
  const node = items()[4];
  expect(within(node).getByText("Won't clear at this pace")).toBeInTheDocument();
  expect(node.textContent).toContain("Only if nothing new arrives:");
  expect(node.textContent).toContain("by 12 Jan 2027");
  expect(node.querySelector(".font-mono")).toBeNull();
});

it("shows the date when the pace is unknown", () => {
  render(
    <TeamSystemDiagram system={{ ...base, arrivalsPerWeek: null, forecastP85: "2027-01-12" }} />,
  );
  const node = items()[4];
  expect(within(node).getByText(whole("12 Jan 2027"))).toBeInTheDocument();
  expect(within(node).queryByText("Won't clear at this pace")).not.toBeInTheDocument();
});

it("keeps the won't-clear date when the backlog size is unknown", () => {
  render(
    <TeamSystemDiagram
      system={{
        ...base,
        arrivalsPerWeek: 53,
        completionsPerWeek: 53,
        forecastP85: "2027-01-12",
        forecastRemaining: null,
      }}
    />,
  );
  expect(items()[4].textContent).toContain("Only if nothing new arrives: by 12 Jan 2027.");
});

it("lets each diagram card keep its own height", () => {
  render(<TeamSystemDiagram system={base} />);
  const list = screen.getByRole("list", { name: "How work moves through the team" });
  expect(list).toHaveClass("sm:items-start");
  expect(list.querySelector(".h-full")).toBeNull();
});

it("the forecast is the chain's last step, in the row with a chevron like the others", () => {
  render(<TeamSystemDiagram system={base} />);
  const last = items().at(-1)!;
  expect(last).toHaveTextContent("P85 finish");
  expect(last).not.toHaveClass("sm:basis-full");
  expect(last.querySelector("svg.hidden")).not.toBeNull();
});

it("a stage's figure, its typical time, sits in its header", () => {
  render(
    <TeamSystemDiagram
      system={{ ...base, stages: [stage("In Review", { share: 0.42, medianSeconds: 15 * 3600 })] }}
    />,
  );
  const header = screen.getByText(whole("15h")).closest(".flex-wrap");
  expect(header).not.toBeNull();
  expect(header).toContainElement(screen.getByText("In Review"));
});

describe("the stage that holds items longest", () => {
  const card = (name: string) =>
    items().find((li) => li.textContent?.includes(name)) as HTMLElement;
  const slow = [
    stage("In Review", { medianSeconds: 3 * 86400 }),
    stage("QA", { medianSeconds: 1 * 86400 }),
  ];

  it("is badged once, inside the slowest stage's card", () => {
    render(<TeamSystemDiagram system={{ ...base, stages: slow }} />);
    expect(screen.getAllByText("Longest typical stay")).toHaveLength(1);
    expect(within(card("In Review")).getByText("Longest typical stay")).toBeInTheDocument();
  });

  it("is a filled pill like the Bottleneck badge, not an outlined box that reads as a field", () => {
    render(<TeamSystemDiagram system={{ ...base, stages: slow }} />);
    const badge = screen.getByText("Longest typical stay");
    expect(badge).toHaveClass("bg-secondary");
    expect(badge).not.toHaveClass("border-border");
  });

  it("is not badged when every stage is below the floor", () => {
    const thin = slow.map((s) => ({ ...s, items: 1 }));
    render(<TeamSystemDiagram system={{ ...base, stages: thin }} />);
    expect(screen.queryByText("Longest typical stay")).not.toBeInTheDocument();
  });

  it("sits beside the Bottleneck badge on a stage that is both", () => {
    const both = [{ ...slow[0], isBottleneck: true } as StageReading, slow[1]];
    render(<TeamSystemDiagram system={{ ...base, stages: both }} />);
    const li = card("In Review");
    expect(within(li).getByText("Bottleneck")).toBeInTheDocument();
    expect(within(li).getByText("Longest typical stay")).toBeInTheDocument();
  });
});
