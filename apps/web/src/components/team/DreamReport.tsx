/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { DreamItem, DreamReport as DreamReportData } from "@t3tools/contracts/team";
import { splitSummary } from "@t3tools/shared/forYou";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { shortDay } from "./PersonalCards";
import { MoreButton, type SeenItems, SeenSections } from "./SeenRows";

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
          <NightItem
            item={item}
            brief={group.title !== "Needs you"}
            onOpenThread={onOpenThread}
            onOpenIssue={onOpenIssue}
          />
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

/** About two lines in a card. */
const LONG_LEAD = 110;

/** What was worked on and how it went, in a line or two until it is opened. */
function NightItem({
  item,
  brief,
  onOpenThread,
  onOpenIssue,
}: {
  item: DreamItem;
  /** Nothing to do about it, so its links wait until it is opened. */
  brief: boolean;
  onOpenThread: (threadId: ThreadId) => void;
  onOpenIssue: (issue: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const { lead, parts } = splitSummary(item.summary);
  const { threadId, issueId } = item;
  const linked = threadId !== null || issueId !== null;
  const hasMore = parts.length > 0 || lead.length > LONG_LEAD || (brief && linked);
  return (
    <div className="flex flex-col gap-1">
      <p className="break-words" dir="auto">
        {item.title}
      </p>
      {lead ? (
        <p
          className={cn("text-xs break-words text-muted-foreground", !open && "line-clamp-2")}
          dir="auto"
        >
          {lead}
        </p>
      ) : null}
      {open
        ? parts.map(({ label, text }) => (
            <p
              key={`${label}${text}`}
              className="text-xs break-words text-muted-foreground"
              dir="auto"
            >
              {label ? <span className="font-medium text-foreground">{`${label}: `}</span> : null}
              {text}
            </p>
          ))
        : null}
      {item.next ? (
        <p className="text-xs break-words" dir="auto">
          <span className="font-medium">Next: </span>
          {item.next}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 empty:hidden">
        {hasMore ? <MoreButton open={open} onToggle={() => setOpen(!open)} /> : null}
        {linked && (open || !brief) ? (
          <span className="-ms-2 flex flex-wrap">
            {threadId !== null ? (
              <Button size="xs" variant="ghost-muted" onClick={() => onOpenThread(threadId)}>
                Conversation
              </Button>
            ) : null}
            {issueId !== null ? (
              <Button size="xs" variant="ghost-muted" onClick={() => onOpenIssue(issueId)}>
                {`#${issueId}`}
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}
