import type {
  TeamBoard,
  TeamEvent,
  TeamIssue,
  TeamIssueAction,
  TeamIssueCreateInput,
  TeamNightOrder,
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
const ORDER = "[order]";
const NIGHTLY_CHECKS = "nightly checks";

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
    action === "answer" ||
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

const madeBy = (issue: TeamIssue, user: string) =>
  teamUser(issue.reporter) === user ||
  (issue.assignee !== null && teamUser(issue.assignee) === user);

export const isFollowed = ({ followed }: Pick<TeamBoard, "followed">, project: string) =>
  followed.some((name) => projectKey(name) === projectKey(project));

/** The viewer or their agents added or hold it, someone asked them, or they follow its project. */
export const concernsViewer = (
  issue: TeamIssue,
  board: Pick<TeamBoard, "viewer" | "followed">,
): boolean =>
  madeBy(issue, board.viewer) || issue.asked === board.viewer || isFollowed(board, issue.project);

/** The issue a title refers to by its number. */
function citedIssue(title: string, find: (id: number) => TeamIssue | undefined) {
  for (const [, id] of title.matchAll(/#(\d+)/g)) {
    const cited = find(Number(id));
    if (cited) return cited;
  }
  return undefined;
}

/**
 * Agents add an issue for each small step of a bigger one. Steps move under the issue they belong
 * to when it is among `issues`, unless someone is asked about the step itself.
 */
export function nestTeamSteps(issues: readonly TeamIssue[]): {
  readonly main: readonly TeamIssue[];
  readonly steps: ReadonlyMap<number, readonly TeamIssue[]>;
} {
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  const main: TeamIssue[] = [];
  const steps = new Map<number, TeamIssue[]>();
  for (const issue of issues) {
    const parent = citedIssue(issue.title, (id) => (id < issue.id ? byId.get(id) : undefined));
    if (!parent || issue.asked || teamUser(parent.reporter) !== teamUser(issue.reporter)) {
      main.push(issue);
    } else {
      steps.set(parent.id, [...(steps.get(parent.id) ?? []), issue]);
    }
  }
  return { main, steps };
}

/** The next steps the viewer can take. `link` is a detail, not a step. */
export function teamIssueActions(
  issue: TeamIssue,
  { viewer, members }: Pick<TeamBoard, "viewer" | "members">,
): readonly TeamIssueAction[] {
  const mine = issue.assignee === viewer;
  const mineOrMyAgents = issue.assignee !== null && teamUser(issue.assignee) === viewer;
  const answer: readonly TeamIssueAction[] = issue.asked === viewer ? ["answer"] : [];
  switch (issue.status) {
    case "open":
    case "assigned":
      return ["claim"];
    case "inProgress":
      return mine ? ["submit", "block", "release"] : mineOrMyAgents ? ["release"] : answer;
    case "blocked":
      return mine ? ["unblock", "release"] : mineOrMyAgents ? ["release"] : answer;
    case "review": {
      const reporter = teamUser(issue.reporter);
      // Whoever wanted the work checks it. If they left the team, anyone but the worker can.
      const mayCheck = members.includes(reporter) ? reporter === viewer : !mine;
      return mayCheck || issue.asked === viewer || members.length === 1 ? ["pass", "fail"] : [];
    }
    case "done":
      // The board only lets the worker's own account reopen.
      return issue.assignee === null || mineOrMyAgents ? ["reopen"] : [];
  }
}

/** Queued issues that someone else put there, with what they did. */
export function teamAlerts(board: TeamBoard) {
  return teamQueue(board).flatMap((issue) => {
    const event = board.events.find(
      (entry) =>
        entry.issueId === issue.id &&
        (entry.kind !== "progress" ||
          (issue.asked === board.viewer && mentions(entry.note, `@${board.viewer}`))),
    );
    return event && event.actor !== board.viewer ? [{ issue, event }] : [];
  });
}

/** What teammates added to projects the viewer follows, without the small steps. */
export function followedNews(board: TeamBoard) {
  const main = new Map(nestTeamSteps(board.issues).main.map((issue) => [issue.id, issue]));
  return board.events.flatMap((event) => {
    const issue = event.kind === "create" ? main.get(event.issueId) : undefined;
    return issue &&
      issue.status !== "done" &&
      issue.assignee !== board.viewer &&
      teamUser(issue.reporter) !== board.viewer &&
      isFollowed(board, issue.project)
      ? [{ issue, event }]
      : [];
  });
}

/** Issues waiting on the viewer. Work their agents have in hand is not. */
export function teamQueue(board: TeamBoard): readonly TeamIssue[] {
  const { viewer } = board;
  return board.issues.filter((issue) => {
    if (issue.asked !== null) return issue.asked === viewer;
    switch (issue.status) {
      case "assigned":
      case "inProgress":
        return issue.assignee === viewer;
      case "blocked":
        return issue.assignee !== null && teamUser(issue.assignee) === viewer;
      case "review":
        return teamUser(issue.reporter) === viewer;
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

/** What `box team post` carries. Dreaming reads it the same way (`order` in its dream.py). */
export const teamNightOrderText = ({ beforeChecks, afterChecks }: TeamNightOrder): string => {
  const numbers = (ids: readonly number[]) => ids.map((id) => `#${id}`);
  return beforeChecks.length + afterChecks.length === 0
    ? ORDER
    : `${ORDER} ${[...numbers(beforeChecks), NIGHTLY_CHECKS, ...numbers(afterChecks)].join(", ")}`;
};

function parseNightOrder(text: string): TeamNightOrder {
  const entries = [...text.matchAll(new RegExp(`#(\\d+)|${NIGHTLY_CHECKS}`, "gi"))].map(([, id]) =>
    id === undefined ? null : Number(id),
  );
  const ids = (from: number, to?: number) => entries.slice(from, to).filter((id) => id !== null);
  const checksAt = Math.max(entries.indexOf(null), 0);
  const beforeChecks = [...new Set(ids(0, checksAt))];
  return {
    beforeChecks,
    afterChecks: [...new Set(ids(checksAt))].filter((id) => !beforeChecks.includes(id)),
  };
}

/** Dreaming only works on issues the viewer reported and nobody else has. */
export const canOrderTeamIssue = (issue: TeamIssue, { viewer }: Pick<TeamBoard, "viewer">) =>
  issue.status !== "done" &&
  teamUser(issue.reporter) === viewer &&
  (issue.assignee === null || teamUser(issue.assignee) === viewer);

const projectKey = (name: string) => name.trim().toLowerCase();

export function findTeamProject(
  projects: readonly TeamProject[],
  name: string,
): TeamProject | undefined {
  return projects.find((project) => projectKey(project.name) === projectKey(name));
}

export interface TeamContributor {
  readonly user: string;
  readonly finished: number;
  readonly working: number;
}

/**
 * Who took on a project's issues, themselves or through their agents, most finished first. Adding
 * or checking an issue isn't working on it.
 */
export function teamContributors(
  issues: readonly TeamIssue[],
  project: string,
): readonly TeamContributor[] {
  const people = new Map<string, TeamContributor>();
  for (const { assignee, status, project: name } of issues) {
    if (assignee === null || status === "assigned" || projectKey(name) !== projectKey(project)) {
      continue;
    }
    const user = teamUser(assignee);
    const { finished, working } = people.get(user) ?? { finished: 0, working: 0 };
    people.set(
      user,
      status === "done"
        ? { user, finished: finished + 1, working }
        : { user, finished, working: working + 1 },
    );
  }
  return [...people.values()].sort(
    (a, b) => b.finished - a.finished || b.working - a.working || a.user.localeCompare(b.user),
  );
}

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
    case "answer":
      return { command: "progress", text: note };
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

/** As Dreaming reads it (`board` in its checker.py): parked until a note unparks it or someone takes it on. */
function staysParked({ parked, status }: TeamIssue, { type, text = "" }: RawBoardEvent): boolean {
  const said = text.toLowerCase().replace(/^[[ ]+/, "");
  switch (type) {
    case "claim":
    case "release":
      return false;
    case "blocked":
      return parked || said.startsWith("parked");
    case "progress":
      if (said.startsWith("parked")) return true;
      if (said.startsWith("unparked")) return false;
      return parked && !(text.startsWith(NEEDS_CHECK) && status !== "done");
    default:
      return parked;
  }
}

/** A name inside a path, branch or address doesn't count. */
const mentions = (text: string, name: string) =>
  text
    .split(/[\s()[\],;:!?'"’]+|\.(?=\s|$)/)
    .some((word) => word.toLowerCase() === name.toLowerCase());

export function foldTeamBoard(
  raw: readonly RawBoardEvent[],
  { viewer, members }: Pick<TeamBoard, "viewer" | "members">,
): Pick<TeamBoard, "issues" | "events" | "projects" | "nightOrder"> {
  /** The teammate a note is for. In a hand-in or a block, their name is enough without the @. */
  const askedIn = (note: string, { assignee }: TeamIssue, plainName: boolean) =>
    members.find(
      (member) =>
        member !== teamUser(assignee ?? "") &&
        (mentions(note, `@${member}`) || (plainName && mentions(note, member))),
    ) ?? null;
  const issues = new Map<number, TeamIssue>();
  const events: TeamEvent[] = [];
  const projects = new Map<string, TeamProject>();
  let nightOrder: TeamNightOrder = { beforeChecks: [], afterChecks: [] };
  for (const entry of raw) {
    const actor = entry.as ? `${entry.by}/${entry.as}` : entry.by;
    const text = entry.text ?? "";
    const record = (issue: TeamIssue, kind: TeamEvent["kind"], note = text) => {
      issues.set(issue.id, kind === "progress" ? issue : { ...issue, movedBy: entry.id });
      events.push({ id: entry.id, issueId: issue.id, actor, kind, note, atMs: entry.ts * 1000 });
    };
    if (entry.type === "task") {
      const assignee = entry.to && entry.to !== "all" && entry.to !== "everyone" ? entry.to : null;
      const status = assignee === null ? "open" : "assigned";
      const fields = parseIssueText(text);
      const project =
        fields.project || (citedIssue(fields.title, (id) => issues.get(id))?.project ?? "");
      record(
        {
          id: entry.id,
          ...fields,
          project,
          reporter: actor,
          assignee,
          status,
          asked: null,
          parked: false,
          movedBy: entry.id,
        },
        "create",
        "",
      );
      continue;
    }
    if (entry.type === "msg") {
      foldTeamProject(projects, entry);
      if (entry.by === viewer && text.startsWith(ORDER)) nightOrder = parseNightOrder(text);
      continue;
    }
    const found = issues.get(entry.task ?? -1);
    if (!found) continue;
    const issue = { ...found, parked: staysParked(found, entry) };
    switch (entry.type) {
      case "claim": {
        const resumes = issue.status === "blocked" && issue.assignee === actor;
        record(
          { ...issue, assignee: actor, status: "inProgress", asked: null },
          resumes ? "unblock" : "claim",
        );
        break;
      }
      case "progress":
        if (issue.status === "inProgress" && text.startsWith(NEEDS_CHECK)) {
          const note = text.slice(NEEDS_CHECK.length).trim();
          record({ ...issue, status: "review", asked: askedIn(note, issue, true) }, "submit", note);
        } else if (issue.status === "review" && text.startsWith(SENT_BACK)) {
          record(
            { ...issue, status: "inProgress", asked: null },
            "fail",
            text.slice(SENT_BACK.length).trim(),
          );
        } else if (text.startsWith(WORKS_IN)) {
          const workIn = text.slice(WORKS_IN.length).trim();
          record({ ...issue, workIn }, "progress", workIn && `Working in ${workIn}`);
        } else if (text.startsWith(PLANNED) && isRoughIdea(issue)) {
          const plan = text.slice(PLANNED.length).trim();
          record({ ...issue, ...parsePlan(plan) }, "progress", plan);
        } else {
          const waiting = issue.asked === entry.by ? null : issue.asked;
          const asked = issue.status === "done" ? null : askedIn(text, issue, false);
          record(
            asked === null || asked === entry.by
              ? { ...issue, asked: waiting }
              : { ...issue, asked, movedBy: entry.id },
            "progress",
          );
        }
        break;
      case "blocked":
        record({ ...issue, status: "blocked", asked: askedIn(text, issue, true) }, "block");
        break;
      case "release":
        record(
          { ...issue, assignee: null, status: "open", asked: null },
          issue.status === "done" ? "reopen" : "release",
        );
        break;
      case "done":
        record(
          { ...issue, status: "done", asked: null },
          issue.status === "review" ? "pass" : "close",
        );
        break;
    }
  }
  // A busy teammate would otherwise push the viewer's own history out.
  const own = events.filter(({ issueId }) => {
    const issue = issues.get(issueId)!;
    return madeBy(issue, viewer) || issue.asked === viewer;
  });
  const kept = new Set([...events.slice(-MAX_EVENTS), ...own.slice(-MAX_EVENTS)]);
  return {
    issues: [...issues.values()].reverse(),
    events: events.filter((event) => kept.has(event)).reverse(),
    projects: [...projects.values()].sort((a, b) => a.name.localeCompare(b.name)),
    nightOrder,
  };
}
