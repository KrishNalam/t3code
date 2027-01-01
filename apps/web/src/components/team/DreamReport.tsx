/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { DreamItem, DreamReport as DreamReportData } from "@t3tools/contracts/team";

import { Button } from "../ui/button";
import { shortDay } from "./PersonalCards";
import { type SeenItems, SeenSections } from "./SeenRows";

/** What needs the person first. An outcome a newer runner adds goes under "Not finished". */
const GROUPS = [
  { title: "Needs you", outcomes: ["needsYou"] },
  { title: "Not finished", outcomes: null },
  { title: "Done", outcomes: ["done"] },
  { title: "Working on it", outcomes: ["running"] },
  { title: "Not reached", outcomes: ["notReached"] },
] as const;
const PLACED: readonly string[] = GROUPS.flatMap(({ outcomes }) => outcomes ?? []);

const groupOf = (item: DreamItem) =>
  GROUPS.find(({ outcomes }) =>
    outcomes === null
      ? !PLACED.includes(item.outcome)
      : outcomes.some((outcome) => outcome === item.outcome),
  );

/** What the night's agents did, what they didn't, and why. */
export function DreamReport({
  report,
  day,
  seen,
  onOpenThread,
  onOpenIssue,
}: {
  report: DreamReportData;
  /** Local day as YYYY-MM-DD. */
  day: string;
  seen: SeenItems;
  onOpenThread: (threadId: ThreadId) => void;
  onOpenIssue: (issue: number) => void;
}) {
  const sections = GROUPS.map((group) => ({
    title: group.title,
    rows: report.items
      .filter((item) => groupOf(item) === group)
      .map((item) => ({
        // The outcome too: what was cleared as unfinished comes back once it is done.
        key: `dream:${report.night}:${item.key}:${item.outcome}`,
        label: item.title,
        body: (
          <div className="flex flex-col gap-0.5">
            <p className="break-words" dir="auto">
              {item.title}
            </p>
            {item.summary ? (
              <p className="text-xs break-words text-muted-foreground" dir="auto">
                {item.summary}
              </p>
            ) : null}
            {item.next ? (
              <p className="text-xs break-words" dir="auto">
                <span className="font-medium">Next: </span>
                {item.next}
              </p>
            ) : null}
            {item.threadId || item.issueId !== null ? (
              <p className="-ms-2 flex flex-wrap">
                {item.threadId ? (
                  <Button
                    size="xs"
                    variant="ghost-muted"
                    onClick={() => onOpenThread(item.threadId!)}
                  >
                    Conversation
                  </Button>
                ) : null}
                {item.issueId !== null ? (
                  <Button
                    size="xs"
                    variant="ghost-muted"
                    onClick={() => onOpenIssue(item.issueId!)}
                  >
                    {`#${item.issueId}`}
                  </Button>
                ) : null}
              </p>
            ) : null}
          </div>
        ),
      })),
  }));
  const count = (title: string) =>
    sections.find((section) => section.title === title)?.rows.length ?? 0;
  const totals = [
    `${count("Done")} done`,
    ...(count("Needs you") ? [`${count("Needs you")} for you`] : []),
    ...(count("Not finished") ? [`${count("Not finished")} not finished`] : []),
    ...(count("Not reached") ? [`${count("Not reached")} not reached`] : []),
  ].join(" · ");
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <p className="font-medium">{report.endedAt === null ? "Still working" : totals}</p>
        <p className="text-xs text-muted-foreground">
          {[report.night === day ? "Last night" : `Night of ${shortDay(report.night)}`, report.note]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <SeenSections sections={sections} seen={seen} empty="You've been through all of it." />
    </div>
  );
}
