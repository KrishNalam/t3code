import * as Schema from "effect/Schema";

export const TeamIssueStatus = Schema.Literals([
  "open",
  "assigned",
  "inProgress",
  "blocked",
  "review",
  "done",
]);
export type TeamIssueStatus = typeof TeamIssueStatus.Type;

const TEAM_ISSUE_ACTIONS = [
  "claim",
  "start",
  "submit",
  "block",
  "unblock",
  "release",
  "pass",
  "fail",
  "reopen",
] as const;
export type TeamIssueAction = (typeof TEAM_ISSUE_ACTIONS)[number];

const TeamMember = Schema.Struct({ id: Schema.String, name: Schema.String });

const TeamProject = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  maintainerId: Schema.String,
  /** The published version. Unreleased work is never part of the shared state. */
  stableVersion: Schema.String,
  summary: Schema.String,
  firstStep: Schema.String,
  usedBy: Schema.Array(Schema.String),
});
export type TeamProject = typeof TeamProject.Type;

const TeamIssue = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  /** What has to be true for a teammate to pass it. */
  acceptance: Schema.String,
  projectId: Schema.NullOr(Schema.String),
  reporterId: Schema.String,
  assigneeId: Schema.NullOr(Schema.String),
  status: TeamIssueStatus,
});
export type TeamIssue = typeof TeamIssue.Type;

const TeamEvent = Schema.Struct({
  issueId: Schema.Number,
  actorId: Schema.String,
  kind: Schema.Literals(["create", ...TEAM_ISSUE_ACTIONS]),
  note: Schema.String,
  at: Schema.String,
});
export type TeamEvent = typeof TeamEvent.Type;

export const TeamWorkspace = Schema.Struct({
  viewerId: Schema.String,
  members: Schema.Array(TeamMember),
  projects: Schema.Array(TeamProject),
  issues: Schema.Array(TeamIssue),
  /** Newest first. */
  events: Schema.Array(TeamEvent),
});
export type TeamWorkspace = typeof TeamWorkspace.Type;

const NEXT_STATUS: Record<TeamIssueAction, TeamIssueStatus> = {
  claim: "assigned",
  start: "inProgress",
  submit: "review",
  block: "blocked",
  unblock: "inProgress",
  release: "open",
  pass: "done",
  fail: "inProgress",
  reopen: "open",
};

/** These mean nothing to the next person without an explanation. */
export function teamActionNeedsNote(action: TeamIssueAction): boolean {
  return action === "submit" || action === "block" || action === "fail" || action === "reopen";
}

export function teamIssueActions(issue: TeamIssue, viewerId: string): readonly TeamIssueAction[] {
  const isAssignee = issue.assigneeId === viewerId;
  switch (issue.status) {
    case "open":
      return ["claim"];
    case "assigned":
      return isAssignee ? ["start", "release"] : [];
    case "inProgress":
      return isAssignee ? ["submit", "block", "release"] : [];
    case "blocked":
      return isAssignee ? ["unblock", "release"] : [];
    case "review":
      // Nobody passes their own work.
      return isAssignee ? [] : ["pass", "fail"];
    case "done":
      return ["reopen"];
  }
}

export function applyTeamIssueAction(
  workspace: TeamWorkspace,
  input: {
    readonly issueId: number;
    readonly action: TeamIssueAction;
    readonly note: string;
    readonly at: string;
  },
): TeamWorkspace {
  const { viewerId } = workspace;
  const issue = workspace.issues.find((candidate) => candidate.id === input.issueId);
  const note = input.note.trim();
  if (!issue || !teamIssueActions(issue, viewerId).includes(input.action)) return workspace;
  if (teamActionNeedsNote(input.action) && note === "") return workspace;
  const status = NEXT_STATUS[input.action];
  const assigneeId =
    input.action === "claim" ? viewerId : status === "open" ? null : issue.assigneeId;
  return {
    ...workspace,
    issues: workspace.issues.map((candidate) =>
      candidate === issue ? { ...issue, status, assigneeId } : candidate,
    ),
    events: [
      { issueId: issue.id, actorId: viewerId, kind: input.action, note, at: input.at },
      ...workspace.events,
    ],
  };
}

export function createTeamIssue(
  workspace: TeamWorkspace,
  input: Pick<TeamIssue, "title" | "acceptance" | "projectId" | "assigneeId"> & {
    readonly at: string;
  },
): TeamWorkspace {
  const title = input.title.trim();
  if (title === "") return workspace;
  const id = Math.max(0, ...workspace.issues.map((issue) => issue.id)) + 1;
  return {
    ...workspace,
    issues: [
      {
        id,
        title,
        acceptance: input.acceptance.trim(),
        projectId: input.projectId,
        reporterId: workspace.viewerId,
        assigneeId: input.assigneeId,
        status: input.assigneeId === null ? "open" : "assigned",
      },
      ...workspace.issues,
    ],
    events: [
      { issueId: id, actorId: workspace.viewerId, kind: "create", note: "", at: input.at },
      ...workspace.events,
    ],
  };
}

export function toggleTeamProjectUse(workspace: TeamWorkspace, projectId: string): TeamWorkspace {
  const { viewerId } = workspace;
  return {
    ...workspace,
    projects: workspace.projects.map((project) =>
      project.id !== projectId
        ? project
        : {
            ...project,
            usedBy: project.usedBy.includes(viewerId)
              ? project.usedBy.filter((id) => id !== viewerId)
              : [...project.usedBy, viewerId],
          },
    ),
  };
}

/** Issues waiting on the viewer: their own work, and reviews of what they reported. */
export function teamQueue({ issues, viewerId }: TeamWorkspace): readonly TeamIssue[] {
  return issues.filter((issue) => {
    if (issue.status === "open" || issue.status === "done") return false;
    if (issue.status !== "review") return issue.assigneeId === viewerId;
    if (issue.assigneeId === viewerId) return false;
    // Someone who fixed their own report needs any other teammate to check it.
    return issue.reporterId === viewerId || issue.reporterId === issue.assigneeId;
  });
}

/* oxlint-disable t3code/no-untranslated-copy -- example records stand in for what people would write */
const EXAMPLE_DAY = "2026-12-28T";

export const EXAMPLE_TEAM_WORKSPACE: TeamWorkspace = {
  viewerId: "alex",
  members: [
    { id: "alex", name: "Alex" },
    { id: "robin", name: "Robin" },
    { id: "kai", name: "Kai" },
    { id: "sam", name: "Sam" },
  ],
  projects: [
    {
      id: "outbox",
      name: "Outbox",
      maintainerId: "alex",
      stableVersion: "1.4",
      summary: "Schedule posts across several channels.",
      firstStep: "Create a draft and preview it without publishing.",
      usedBy: ["alex", "sam"],
    },
    {
      id: "atlas",
      name: "Atlas",
      maintainerId: "robin",
      stableVersion: "2.1",
      summary: "Organize research and files.",
      firstStep: "Upload an example file and watch the progress indicator.",
      usedBy: ["robin"],
    },
    {
      id: "pulse",
      name: "Pulse",
      maintainerId: "kai",
      stableVersion: "1.0",
      summary: "Track service health and changes.",
      firstStep: "Open the sample incident and read its timeline.",
      usedBy: ["kai", "sam"],
    },
  ],
  issues: [
    {
      id: 42,
      title: "Large file uploads fail without a message",
      acceptance: "A 200 MB upload finishes, and a dropped connection shows an error.",
      projectId: "atlas",
      reporterId: "alex",
      assigneeId: "robin",
      status: "review",
    },
    {
      id: 41,
      title: "Try onboarding with a fresh account",
      acceptance: "Someone new sends a first draft without asking for help.",
      projectId: "outbox",
      reporterId: "robin",
      assigneeId: "alex",
      status: "assigned",
    },
    {
      id: 40,
      title: "Collect ideas for the next build day",
      acceptance: "Three ideas, each with a sentence on who it is for.",
      projectId: null,
      reporterId: "sam",
      assigneeId: null,
      status: "open",
    },
    {
      id: 39,
      title: "Incident timeline skips the first event",
      acceptance: "The sample incident shows all five events.",
      projectId: "pulse",
      reporterId: "kai",
      assigneeId: "sam",
      status: "done",
    },
  ],
  events: [
    {
      issueId: 42,
      actorId: "robin",
      kind: "submit",
      note: "Fixed in candidate 2.1.1. Three sample uploads passed.",
      at: `${EXAMPLE_DAY}14:20:00.000Z`,
    },
    {
      issueId: 39,
      actorId: "kai",
      kind: "pass",
      note: "Replayed the sample incident. All five events show.",
      at: `${EXAMPLE_DAY}12:05:00.000Z`,
    },
    {
      issueId: 41,
      actorId: "alex",
      kind: "claim",
      note: "",
      at: `${EXAMPLE_DAY}11:30:00.000Z`,
    },
    {
      issueId: 40,
      actorId: "sam",
      kind: "create",
      note: "",
      at: `${EXAMPLE_DAY}10:00:00.000Z`,
    },
  ],
};
