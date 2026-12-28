import type {
  TeamBoard,
  TeamEvent,
  TeamIssue,
  TeamIssueAction,
  TeamIssueCreateInput,
} from "@t3tools/contracts/team";

/**
 * Treehouse's board has no review step or issue fields. They travel as plain text that people
 * and agents using `box team` can read and write themselves.
 */
const NEEDS_CHECK = "[needs check]";
const SENT_BACK = "[sent back]";
const DONE_WHEN = "Done when: ";
const PROJECT = "Project: ";

/** One line of Treehouse's board.jsonl. */
export interface RawBoardEvent {
  readonly id: number;
  readonly ts: number;
  readonly type: string;
  readonly by: string;
  readonly as?: string | undefined;
  readonly text?: string | undefined;
  readonly to?: string | undefined;
  readonly task?: number | undefined;
}

const MAX_EVENTS = 300;

/** The account behind `user` or `user/agent`. */
export const teamUser = (identity: string) => identity.split("/")[0]!;

export function teamActionNeedsNote(action: TeamIssueAction): boolean {
  return action === "submit" || action === "block" || action === "fail";
}

export function teamIssueActions(
  issue: TeamIssue,
  { viewer, members }: Pick<TeamBoard, "viewer" | "members">,
): readonly TeamIssueAction[] {
  const mine = issue.assignee === viewer;
  const mineOrMyAgents = issue.assignee !== null && teamUser(issue.assignee) === viewer;
  switch (issue.status) {
    case "open":
    case "assigned":
      return ["claim"];
    case "inProgress":
      return mine ? ["submit", "block", "release"] : mineOrMyAgents ? ["release"] : [];
    case "blocked":
      return mine ? ["unblock", "release"] : mineOrMyAgents ? ["release"] : [];
    case "review":
      // Nobody passes their own work, unless there is nobody else to ask.
      return mine && members.length > 1 ? [] : ["pass", "fail"];
    case "done":
      // The board only lets the worker's own account reopen.
      return issue.assignee === null || mineOrMyAgents ? ["reopen"] : [];
  }
}

/** Queued issues that someone else put there, with what they did. */
export function teamAlerts(board: TeamBoard) {
  return teamQueue(board).flatMap((issue) => {
    const event = board.events.find(
      (entry) => entry.issueId === issue.id && entry.kind !== "progress",
    );
    return event && event.actor !== board.viewer ? [{ issue, event }] : [];
  });
}

/** Issues waiting on the viewer. Work their agents have in hand is not. */
export function teamQueue(board: TeamBoard): readonly TeamIssue[] {
  const { viewer } = board;
  return board.issues.filter((issue) => {
    const mine = issue.assignee === viewer;
    switch (issue.status) {
      case "assigned":
      case "inProgress":
        return mine;
      case "blocked":
        return issue.assignee !== null && teamUser(issue.assignee) === viewer;
      case "review": {
        if (!teamIssueActions(issue, board).includes("pass")) return false;
        // Someone who fixed their own report needs any other teammate to check it.
        const reporter = teamUser(issue.reporter);
        return reporter === viewer || reporter === teamUser(issue.assignee ?? "");
      }
      default:
        return false;
    }
  });
}

export function teamIssueText({ title, acceptance, project }: TeamIssueCreateInput): string {
  return [
    title,
    ...(project.trim() ? [`${PROJECT}${project.trim()}`] : []),
    ...(acceptance.trim() ? [`${DONE_WHEN}${acceptance.trim()}`] : []),
  ].join("\n");
}

function parseIssueText(text: string) {
  const doneAt = text.indexOf(`\n${DONE_WHEN}`);
  const head = (doneAt === -1 ? text : text.slice(0, doneAt)).split("\n");
  const projectLine = head.slice(1).find((line) => line.startsWith(PROJECT));
  return {
    title: head.filter((line) => line !== projectLine).join("\n"),
    project: projectLine?.slice(PROJECT.length) ?? "",
    acceptance: doneAt === -1 ? "" : text.slice(doneAt + 1 + DONE_WHEN.length),
  };
}

/** The `box team` subcommand that records an action. */
export function teamActionCommand(
  action: TeamIssueAction,
  note: string,
): { readonly command: "claim" | "progress" | "blocked" | "release" | "done"; text: string } {
  switch (action) {
    case "claim":
    case "unblock":
      return { command: "claim", text: "" };
    case "submit":
      return { command: "progress", text: `${NEEDS_CHECK} ${note}` };
    case "fail":
      return { command: "progress", text: `${SENT_BACK} ${note}` };
    case "block":
      return { command: "blocked", text: note };
    case "release":
    case "reopen":
      return { command: "release", text: "" };
    case "pass":
      return { command: "done", text: note };
  }
}

export function foldTeamBoard(raw: readonly RawBoardEvent[]): Pick<TeamBoard, "issues" | "events"> {
  const issues = new Map<number, TeamIssue>();
  const events: TeamEvent[] = [];
  for (const entry of raw) {
    const actor = entry.as ? `${entry.by}/${entry.as}` : entry.by;
    const text = entry.text ?? "";
    const record = (issue: TeamIssue, kind: TeamEvent["kind"], note = text) => {
      issues.set(issue.id, issue);
      events.push({ id: entry.id, issueId: issue.id, actor, kind, note, atMs: entry.ts * 1000 });
    };
    if (entry.type === "task") {
      const assignee = entry.to && entry.to !== "all" && entry.to !== "everyone" ? entry.to : null;
      const status = assignee === null ? "open" : "assigned";
      record(
        { id: entry.id, ...parseIssueText(text), reporter: actor, assignee, status },
        "create",
        "",
      );
      continue;
    }
    const issue = issues.get(entry.task ?? -1);
    if (!issue) continue;
    switch (entry.type) {
      case "claim": {
        const resumes = issue.status === "blocked" && issue.assignee === actor;
        record({ ...issue, assignee: actor, status: "inProgress" }, resumes ? "unblock" : "claim");
        break;
      }
      case "progress":
        if (issue.status === "inProgress" && text.startsWith(NEEDS_CHECK)) {
          record({ ...issue, status: "review" }, "submit", text.slice(NEEDS_CHECK.length).trim());
        } else if (issue.status === "review" && text.startsWith(SENT_BACK)) {
          record({ ...issue, status: "inProgress" }, "fail", text.slice(SENT_BACK.length).trim());
        } else {
          record(issue, "progress");
        }
        break;
      case "blocked":
        record({ ...issue, status: "blocked" }, "block");
        break;
      case "release":
        record(
          { ...issue, assignee: null, status: "open" },
          issue.status === "done" ? "reopen" : "release",
        );
        break;
      case "done":
        record({ ...issue, status: "done" }, issue.status === "review" ? "pass" : "close");
        break;
    }
  }
  return {
    issues: [...issues.values()].reverse(),
    events: events.slice(-MAX_EVENTS).reverse(),
  };
}
