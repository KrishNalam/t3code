import { expect, it } from "vite-plus/test";

import { parseBrief, parseCalendar, pastEvents, seenKey, splitSummary } from "./forYou.ts";

it("splits a report into parts without losing any of its text", () => {
  const report = `# Outbox brief

Two things need you.
Both are due this week.

## Needs action
- **Canvas quiz** closes Friday
  - 20 minutes

  [Open it](https://example.com)
- [ ] Reply to Sam

**Jobs:**
| Company | Due |
|---|---|
| SOTI | Jan 9 |

1. Run this:
   \`\`\`sh
   ## not a heading

   - not an item
   \`\`\`
`;
  expect(parseBrief(report)).toEqual([
    { title: "Outbox brief", items: ["Two things need you.\nBoth are due this week."] },
    {
      title: "Needs action",
      items: [
        "**Canvas quiz** closes Friday\n- 20 minutes\n\n[Open it](https://example.com)",
        "Reply to Sam",
      ],
    },
    {
      title: "Jobs",
      items: [
        "| Company | Due |\n|---|---|\n| SOTI | Jan 9 |",
        "Run this:\n```sh\n## not a heading\n\n- not an item\n```",
      ],
    },
  ]);
});

it("keeps something cleared until what it says changes", () => {
  expect(seenKey("brief", "Quiz  closes\nFriday")).toBe(seenKey("brief", "Quiz closes Friday"));
  expect(seenKey("brief", "Quiz closes Friday")).not.toBe(seenKey("brief", "Quiz closes Monday"));
});

/** What is left of a report about events on January 1, 2027. */
const left = (report: string) =>
  parseBrief(report).flatMap((section) => {
    const past = pastEvents(section, "2027-01-01");
    return section.items.filter((_, index) => !past[index]);
  });

it.each([
  "- HackB 2026-12-01",
  "- **HackB** · December 31, 2026",
  "- HackB, Nov 14–16, 2026",
  "- HackB, Nov 14, 15 and 16, 2026",
  "- HackB, Sept. 30 - Oct 2nd, 2026",
  "- HackB, 14 to 16 November 2026",
  "- HackB, 30 November – 1 December 2026",
  "- HackB, November 2026",
  "- HackB, December 30, 2025 to January 2, 2026. You may submit late.",
  "**November 14, 2026**\n\nHackB Toronto\n\n[Project](https://example.com/2027-05-01)",
  "**HackB**\n- Date: Saturday, November 14, 2026\n- Toronto",
])("an event leaves once its last day is over: %s", (report) => {
  expect(left(report)).toEqual([]);
});

it.each([
  "- HackA 2027-01-01",
  "- HackA, December 30, 2026 – January 2, 2027",
  "- HackA, Dec 30 – Jan 2, 2027",
  "- HackA, 30 December to 2 January 2027",
  "- HackA, January 2027",
  "- HackA, date not known yet",
  "- HackA, Nov 14",
  "- HackA, date TBA, applications closed December 1, 2026",
  "- HackA, applications closed December 1, 2026, event Jan 30–31",
  "- HackA https://example.com/2026-11-14/",
  "**January 30, 2027**\n\nHackA, applied December 20, 2026",
])("an event that is ahead, today or undated stays: %s", (report) => {
  expect(left(report)).toHaveLength(1);
});

it("an event that is over leaves the undated ones beside it", () => {
  expect(left("## Hackathons\n- HackB 2026-12-01\n- HackC, no date yet")).toEqual([
    "HackC, no date yet",
  ]);
});

it("shows the first sentence of a long summary and keeps the rest in labelled parts", () => {
  expect(splitSummary("Settled 31 conversations. Moved one event.")).toEqual({
    lead: "Settled 31 conversations. Moved one event.",
    parts: [],
  });
  expect(
    splitSummary(
      `Checked and closed: Tried release 0.1.18-dream.2027 with made-up data. ${"It held up well. ".repeat(8)}Not tried: the undo button. Good to know: see https://example.com/a.\nTo fix: nothing.`,
    ),
  ).toEqual({
    lead: "Checked and closed: Tried release 0.1.18-dream.2027 with made-up data.",
    parts: [
      { label: "", text: "It held up well. ".repeat(8).trim() },
      { label: "Not tried", text: "the undo button." },
      { label: "Good to know", text: "see https://example.com/a." },
      { label: "To fix", text: "nothing." },
    ],
  });
});

it("reads calendar lines in order and ignores the rest", () => {
  expect(
    parseCalendar(`# Week 1
- 2027-01-05 14:00-15:30 Study: limits
- 2027-01-05 9:00 Lecture
- 2027-01-04 Assignment 1 due
- someday 10:00 Nothing
- 2027-19-40 Not a day`),
  ).toEqual([
    { date: "2027-01-04", time: "", title: "Assignment 1 due" },
    { date: "2027-01-05", time: "9:00", title: "Lecture" },
    { date: "2027-01-05", time: "14:00-15:30", title: "Study: limits" },
  ]);
});
