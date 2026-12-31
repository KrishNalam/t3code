/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { TeamBoard, TeamEvent, TeamIssue, TeamProject } from "@t3tools/contracts/team";
import { teamProjectStage } from "@t3tools/shared/teamBoard";
import { useNavigate } from "@tanstack/react-router";

import { Badge } from "../ui/badge";
import {
  displayName,
  formatEventTime,
  PROJECT_STAGE,
  ProjectTag,
  projectLabel,
  STATUS,
} from "./teamDisplay";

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

const dayKey = (atMs: number) => new Date(atMs).toDateString();

function dayTitle(atMs: number): string {
  const now = new Date();
  if (dayKey(atMs) === now.toDateString()) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(atMs) === yesterday.toDateString()) return "Yesterday";
  return new Date(atMs).toLocaleDateString(undefined, { dateStyle: "full" });
}

/** One entry per issue per day, newest first. */
function updatesByDay(board: TeamBoard) {
  const issues = new Map(board.issues.map((issue) => [issue.id, issue]));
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
      .filter((project) => !project.private)
      .map((project) => ({ atMs: project.publishedAtMs, project })),
  ].toSorted((a, b) => b.atMs - a.atMs);
  return Map.groupBy(entries, (entry) => dayKey(entry.atMs));
}

export function TeamUpdates({ board }: { board: TeamBoard }) {
  const navigate = useNavigate();
  const days = [...updatesByDay(board).values()];
  if (days.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing has happened on the board yet.</p>;
  }
  return days.map((entries) => (
    <section key={dayKey(entries[0]!.atMs)} className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">{dayTitle(entries[0]!.atMs)}</h2>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {entries.map((entry) => {
          const isIssue = "issue" in entry;
          return (
            <li key={isIssue ? `issue-${entry.issue.id}` : `project-${entry.project.name}`}>
              <button
                type="button"
                onClick={() =>
                  void navigate({
                    to: "/team",
                    search: isIssue
                      ? { view: "issues", issue: entry.issue.id }
                      : { view: "projects" },
                  })
                }
                className="flex w-full cursor-pointer flex-col gap-1 px-3 py-2.5 text-left text-sm hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {isIssue ? (
                  <IssueEntry board={board} issue={entry.issue} events={entry.events} />
                ) : (
                  <>
                    <span className="flex flex-wrap items-center gap-2">
                      <ProjectTag name={entry.project.name} />
                      <Badge variant={PROJECT_STAGE[teamProjectStage(entry.project)].variant}>
                        {PROJECT_STAGE[teamProjectStage(entry.project)].label}
                      </Badge>
                    </span>
                    <span className="break-words">
                      {`${displayName(entry.project.owner)} updated ${entry.project.name} ${entry.project.version}`.trim()}
                    </span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  ));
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
  const time = new Date(latest.atMs).toLocaleTimeString(undefined, { timeStyle: "short" });
  return (
    <>
      <span className="flex flex-wrap items-center gap-2">
        <ProjectTag name={projectLabel(board, issue.project)} />
        <Badge variant={STATUS[issue.status].variant}>{STATUS[issue.status].label}</Badge>
      </span>
      <span className="break-words font-medium" dir="auto">
        {`#${issue.id} ${issue.title}`}
      </span>
      <span className="line-clamp-2 break-words text-muted-foreground" dir="auto">
        {`${displayName(latest.actor)} ${EVENT_LABELS[latest.kind]}${latest.note ? `: ${latest.note}` : ""}`}
      </span>
      <span className="text-xs text-muted-foreground">
        {events.length > 1
          ? `${time} · ${events.length - 1} earlier ${events.length === 2 ? "update" : "updates"} that day`
          : time}
      </span>
    </>
  );
}

export function IssueHistory({ events }: { events: readonly TeamEvent[] }) {
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {events.map((event) => (
        <li key={event.id}>
          <p className="break-words">
            <span className="font-medium">{displayName(event.actor)}</span>{" "}
            {EVENT_LABELS[event.kind]}
          </p>
          {event.note ? (
            <p className="whitespace-pre-wrap break-words text-muted-foreground" dir="auto">
              {event.note}
            </p>
          ) : null}
          <time
            dateTime={new Date(event.atMs).toISOString()}
            className="text-xs text-muted-foreground"
          >
            {formatEventTime(event.atMs)}
          </time>
        </li>
      ))}
    </ol>
  );
}
