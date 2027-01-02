/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { TeamBoard, TeamEvent, TeamIssue, TeamProject } from "@t3tools/contracts/team";
import { isOldNews, seenKey } from "@t3tools/shared/forYou";
import { concernsViewer, isFollowed } from "@t3tools/shared/teamBoard";
import { useNavigate } from "@tanstack/react-router";
import { BoxIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { type SeenItems, SeenSections } from "./SeenRows";
import { displayName, projectLabel, shortEventTime, splitTitle, StatusDot } from "./teamDisplay";

const EVENT_LABELS: Record<TeamEvent["kind"], string> = {
  create: "added this",
  progress: "posted an update",
  close: "closed this without a check",
  claim: "claimed this",
  submit: "asked for a check",
  block: "is blocked",
  unblock: "resumed work",
  release: "released this",
  pass: "checked and closed this",
  fail: "sent this back",
  reopen: "reopened this",
};

type Entry =
  | { readonly atMs: number; readonly issue: TeamIssue; readonly events: TeamEvent[] }
  | { readonly atMs: number; readonly project: TeamProject };

const entryKey = (entry: Entry) =>
  "issue" in entry ? `issue-${entry.issue.id}` : `project-${entry.project.name}`;

// Canada writes dates as YYYY-MM-DD.
const localDay = (atMs: number) => new Date(atMs).toLocaleDateString("en-CA");

const dayKey = (atMs: number) => new Date(atMs).toDateString();

function dayTitle(atMs: number): string {
  const now = new Date();
  if (dayKey(atMs) === now.toDateString()) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(atMs) === yesterday.toDateString()) return "Yesterday";
  return new Date(atMs).toLocaleDateString(undefined, { dateStyle: "full" });
}

/** One entry per issue per day, newest first. */
function updatesByDay(board: TeamBoard, everyone: boolean) {
  const issues = new Map(
    board.issues
      .filter((issue) => everyone || concernsViewer(issue, board))
      .map((issue) => [issue.id, issue]),
  );
  const byIssue = new Map<string, Entry & { events: TeamEvent[] }>();
  for (const event of board.events) {
    const issue = issues.get(event.issueId);
    if (!issue) continue;
    const key = `${dayKey(event.atMs)}:${issue.id}`;
    const entry = byIssue.get(key);
    if (entry) entry.events.push(event);
    else byIssue.set(key, { atMs: event.atMs, issue, events: [event] });
  }
  const entries: Entry[] = [
    ...byIssue.values(),
    ...board.projects
      .filter(
        (project) =>
          !project.private &&
          (everyone || project.owner === board.viewer || isFollowed(board, project.name)),
      )
      .map((project) => ({ atMs: project.publishedAtMs, project })),
  ].toSorted((a, b) => b.atMs - a.atMs);
  return Map.groupBy(entries, (entry) => dayKey(entry.atMs));
}

/** The viewer's updates on For you, where they leave once seen or after two weeks. */
export function UpdatesForYou({
  board,
  day,
  seen,
}: {
  board: TeamBoard;
  /** Local day as YYYY-MM-DD. */
  day: string;
  seen: SeenItems;
}) {
  return (
    <div className="@container/updates">
      <SeenSections
        seen={seen}
        empty="Nothing new for you."
        clearAll
        sections={[...updatesByDay(board, false).values()].map((entries) => ({
          title: dayTitle(entries[0]!.atMs),
          rows: entries.map((entry) => ({
            // Something new on the same issue that day brings it back.
            key: seenKey("update", `${entryKey(entry)} ${entry.atMs}`),
            label: "issue" in entry ? splitTitle(entry.issue.title).heading : entry.project.name,
            old: isOldNews(localDay(entry.atMs), day),
            body: <UpdateEntry board={board} entry={entry} everyone={false} />,
          })),
        }))}
      />
    </div>
  );
}

export function TeamUpdates({ board, everyone }: { board: TeamBoard; everyone: boolean }) {
  const days = [...updatesByDay(board, everyone).values()];
  if (days.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing new for you yet.</p>;
  }
  return (
    <div className="@container/updates flex flex-col gap-4">
      {days.map((entries) => (
        <section key={dayKey(entries[0]!.atMs)}>
          <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">
            {dayTitle(entries[0]!.atMs)}
          </h2>
          <ul>
            {entries.map((entry) => (
              <li key={entryKey(entry)}>
                <UpdateEntry board={board} entry={entry} everyone={everyone} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function UpdateEntry({
  board,
  entry,
  everyone,
}: {
  board: TeamBoard;
  entry: Entry;
  everyone: boolean;
}) {
  const navigate = useNavigate();
  const isIssue = "issue" in entry;
  return (
    <button
      type="button"
      onClick={() =>
        void navigate({
          to: "/team",
          search: isIssue
            ? { view: "issues", issue: entry.issue.id, ...(everyone ? { everyone } : {}) }
            : { view: "projects", project: entry.project.name },
        })
      }
      className="grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @4xl/updates:grid-cols-[auto_minmax(0,2fr)_minmax(0,3fr)_auto]"
    >
      {isIssue ? (
        <IssueEntry board={board} issue={entry.issue} events={entry.events} />
      ) : (
        <EntryCells
          leading={<BoxIcon aria-hidden className="size-2.5" />}
          title={entry.project.name}
          what={`${displayName(entry.project.owner, board.viewer)} updated this project`}
          atMs={entry.atMs}
        />
      )}
    </button>
  );
}

function EntryCells({
  leading,
  title,
  what,
  atMs,
}: {
  leading: ReactNode;
  title: string;
  what: string;
  atMs: number;
}) {
  return (
    <>
      {leading}
      <span className="truncate" dir="auto">
        {title}
      </span>
      <span
        className="col-start-2 row-start-2 truncate text-xs text-muted-foreground @4xl/updates:col-start-3 @4xl/updates:row-start-1 @4xl/updates:text-sm"
        dir="auto"
      >
        {what}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {new Date(atMs).toLocaleTimeString(undefined, { timeStyle: "short" })}
      </span>
    </>
  );
}

function IssueEntry({
  board,
  issue,
  events,
}: {
  board: TeamBoard;
  issue: TeamIssue;
  events: readonly TeamEvent[];
}) {
  const latest = events[0]!;
  const project = projectLabel(board, issue.project);
  return (
    <EntryCells
      leading={<StatusDot issue={issue} />}
      title={splitTitle(issue.title).heading}
      what={[
        ...(project ? [project] : []),
        `${displayName(latest.actor, board.viewer)} ${EVENT_LABELS[latest.kind]}${latest.note ? `: ${latest.note}` : ""}`,
      ].join(" · ")}
      atMs={latest.atMs}
    />
  );
}

const RECENT_EVENTS = 4;

export function IssueHistory({ events, viewer }: { events: readonly TeamEvent[]; viewer: string }) {
  const [all, setAll] = useState(false);
  return (
    <div className="flex flex-col items-start gap-3">
      <ol className="flex w-full flex-col gap-3">
        {(all ? events : events.slice(0, RECENT_EVENTS)).map((event) => (
          <li key={event.id}>
            <p className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 break-words">
                {`${displayName(event.actor, viewer)} ${EVENT_LABELS[event.kind]}`}
              </span>
              <time
                dateTime={new Date(event.atMs).toISOString()}
                className="shrink-0 text-xs text-muted-foreground"
              >
                {shortEventTime(event.atMs)}
              </time>
            </p>
            {event.note ? <EventNote note={event.note} /> : null}
          </li>
        ))}
      </ol>
      {!all && events.length > RECENT_EVENTS ? (
        <Button size="xs" variant="ghost-muted" onClick={() => setAll(true)}>
          {`Show ${events.length - RECENT_EVENTS} earlier`}
        </Button>
      ) : null}
    </div>
  );
}

/** About three lines in the narrowest column it is shown in. */
const LONG_NOTE = 140;

function EventNote({ note }: { note: string }) {
  const [open, setOpen] = useState(false);
  const long = note.length > LONG_NOTE;
  return (
    <div className="text-muted-foreground">
      <p
        className={cn("break-words", open ? "whitespace-pre-wrap" : long && "line-clamp-3")}
        dir="auto"
      >
        {note}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="cursor-pointer rounded text-xs underline underline-offset-2 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {open ? "Show less" : "Read all"}
        </button>
      ) : null}
    </div>
  );
}
