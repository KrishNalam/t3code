import type {
  TeamBoard,
  TeamEvent,
  TeamIssue,
  TeamIssueAction,
  TeamIssueCreateInput,
  TeamProject,
  TeamProjectPublishInput,
} from "@t3tools/contracts/team";

/**
 * Treehouse's board has no review step, issue fields or projects. They travel as plain text that people
 * and agents using `box team` can read and write themselves.
 */
const NEEDS_CHECK = "[needs check]";
const SENT_BACK = "[sent back]";
const DONE_WHEN = "Done when: ";
const PROJECT = "Project: ";
const WORK_IN = "Work in: ";
const WORKS_IN = "[work in]";
const PLANNED = "[plan]";
const PUBLISHED = "[project] ";
const UNPUBLISHED = "[project removed] ";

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
  return (
    action === "submit" ||
    action === "block" ||
    action === "fail" ||
    action === "link" ||
    action === "plan"
  );
}

/** Not started, and missing the project or the finish line that would make it an issue. */
export const isRoughIdea = (issue: TeamIssue) =>
  (issue.status === "open" || issue.status === "assigned") &&
  (issue.project === "" || issue.acceptance === "");

/** Whoever reported or claimed an issue can say where its work happens. */
export function canLinkTeamIssue(issue: TeamIssue, { viewer }: Pick<TeamBoard, "viewer">): boolean {
  return (
    issue.status !== "done" &&
    [issue.reporter, issue.assignee].some((who) => who !== null && teamUser(who) === viewer)
  );
}

/** The next steps the viewer can take. `link` is a detail, not a step. */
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

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function teamIssueText({
  title,
  acceptance,
  project,
  workIn = "",
}: TeamIssueCreateInput): string {
  return [
    title,
    ...(project.trim() ? [`${PROJECT}${oneLine(project)}`] : []),
    ...(workIn.trim() ? [`${WORK_IN}${oneLine(workIn)}`] : []),
    ...(acceptance.trim() ? [`${DONE_WHEN}${acceptance.trim()}`] : []),
  ].join("\n");
}

/** The note of a `plan` action. */
export const teamPlanNote = (plan: { readonly project: string; readonly acceptance: string }) =>
  teamIssueText({ title: "", assignee: null, ...plan }).trim();

function parsePlan(note: string) {
  const { project, acceptance } = parseIssueText(`\n${note.trim()}`);
  return project && acceptance.trim() ? { project, acceptance } : null;
}

export const isTeamPlanNote = (note: string) => parsePlan(note) !== null;

function parseIssueText(text: string) {
  const doneAt = text.indexOf(`\n${DONE_WHEN}`);
  const head = (doneAt === -1 ? text : text.slice(0, doneAt)).split("\n");
  const projectLine = head.slice(1).find((line) => line.startsWith(PROJECT));
  const workInLine = head.slice(1).find((line) => line.startsWith(WORK_IN));
  return {
    title: head.filter((line) => line !== projectLine && line !== workInLine).join("\n"),
    project: projectLine?.slice(PROJECT.length).trim() ?? "",
    workIn: workInLine?.slice(WORK_IN.length).trim() ?? "",
    acceptance: doneAt === -1 ? "" : text.slice(doneAt + 1 + DONE_WHEN.length),
  };
}

/** What `box team post` carries. Everything after `Setup: ` is the steps. */
export function teamProjectText(project: TeamProjectPublishInput): string {
  return [
    `${PUBLISHED}${oneLine(project.name)}`,
    ...(project.version.trim() ? [`Version: ${oneLine(project.version)}`] : []),
    ...(project.link.trim() ? [`Link: ${oneLine(project.link)}`] : []),
    ...(project.kind.trim() ? [`Kind: ${oneLine(project.kind)}`] : []),
    ...(project.about.trim() ? [`About: ${oneLine(project.about)}`] : []),
    ...(project.setup.trim() ? [`Setup: ${project.setup.trim()}`] : []),
  ].join("\n");
}

export const teamProjectRemovalText = (name: string) => `${UNPUBLISHED}${oneLine(name)}`;

const projectKey = (name: string) => name.trim().toLowerCase();

export function findTeamProject(
  projects: readonly TeamProject[],
  name: string,
): TeamProject | undefined {
  return projects.find((project) => projectKey(project.name) === projectKey(name));
}

/** Whether the people who read the board's issues can also see this project. */
export const isOnBoard = (project: TeamProject, { name }: Pick<TeamBoard, "name">) =>
  !project.private && (project.team === "" || project.team === name);

/** Nothing to open means it isn't started; only a stable version can be set up by others. */
export function teamProjectStage({
  link,
  version,
}: Pick<TeamProject, "link" | "version">): "ready" | "inProgress" | "notStarted" {
  return link === "" ? "notStarted" : version === "" ? "inProgress" : "ready";
}

function parseProjectText(text: string) {
  const setupAt = text.indexOf("\nSetup: ");
  const lines = (setupAt === -1 ? text : text.slice(0, setupAt)).split("\n");
  const field = (label: string) =>
    lines
      .find((line) => line.startsWith(`${label}: `))
      ?.slice(label.length + 2)
      .trim() ?? "";
  return {
    name: lines[0]!.slice(PUBLISHED.length).trim(),
    about: field("About"),
    kind: field("Kind"),
    link: field("Link"),
    version: field("Version"),
    setup: setupAt === -1 ? "" : text.slice(setupAt + "\nSetup: ".length),
  };
}

/** Applies one post. Someone else's post about a published project changes nothing. */
function foldTeamProject(projects: Map<string, TeamProject>, { by, ts, text = "" }: RawBoardEvent) {
  const mayChange = (name: string) => (projects.get(projectKey(name))?.owner ?? by) === by;
  if (text.startsWith(UNPUBLISHED)) {
    const name = text.slice(UNPUBLISHED.length);
    if (mayChange(name)) projects.delete(projectKey(name));
    return;
  }
  if (!text.startsWith(PUBLISHED)) return;
  const project = parseProjectText(text);
  if (project.name && mayChange(project.name)) {
    projects.set(projectKey(project.name), {
      ...project,
      owner: by,
      publishedAtMs: ts * 1000,
      private: false,
      team: "",
    });
  }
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
    case "link":
      return { command: "progress", text: `${WORKS_IN} ${oneLine(note)}` };
    case "plan":
      return { command: "progress", text: `${PLANNED}\n${note}` };
    case "block":
      return { command: "blocked", text: note };
    case "release":
    case "reopen":
      return { command: "release", text: "" };
    case "pass":
      return { command: "done", text: note };
  }
}

export function foldTeamBoard(
  raw: readonly RawBoardEvent[],
): Pick<TeamBoard, "issues" | "events" | "projects"> {
  const issues = new Map<number, TeamIssue>();
  const events: TeamEvent[] = [];
  const projects = new Map<string, TeamProject>();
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
    if (entry.type === "msg") {
      foldTeamProject(projects, entry);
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
        } else if (text.startsWith(WORKS_IN)) {
          const workIn = text.slice(WORKS_IN.length).trim();
          record({ ...issue, workIn }, "progress", workIn && `Working in ${workIn}`);
        } else if (text.startsWith(PLANNED) && isRoughIdea(issue)) {
          const plan = text.slice(PLANNED.length).trim();
          record({ ...issue, ...parsePlan(plan) }, "progress", plan);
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
    projects: [...projects.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
