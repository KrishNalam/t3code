import { expect, it } from "vite-plus/test";

import {
  applyTeamIssueAction,
  createTeamIssue,
  EXAMPLE_TEAM_WORKSPACE,
  teamQueue,
  type TeamIssueAction,
  type TeamWorkspace,
} from "./teamWorkspace.ts";

const at = "2026-12-28T15:00:00.000Z";
const act = (
  workspace: TeamWorkspace,
  viewerId: string,
  action: TeamIssueAction,
  issueId: number,
  note = "",
) => applyTeamIssueAction({ ...workspace, viewerId }, { issueId, action, note, at });
const issue = (workspace: TeamWorkspace, id: number) =>
  workspace.issues.find((candidate) => candidate.id === id);

it("only closes work a teammate checked, and sends failed checks back to the worker", () => {
  const own = act(EXAMPLE_TEAM_WORKSPACE, "robin", "pass", 42);
  expect(issue(own, 42)?.status).toBe("review");

  const unexplained = act(EXAMPLE_TEAM_WORKSPACE, "alex", "fail", 42, "  ");
  expect(issue(unexplained, 42)?.status).toBe("review");

  const failed = act(EXAMPLE_TEAM_WORKSPACE, "alex", "fail", 42, "Still silent offline");
  expect(issue(failed, 42)).toMatchObject({ status: "inProgress", assigneeId: "robin" });

  const passed = act(act(failed, "robin", "submit", 42, "Shows an error now"), "alex", "pass", 42);
  expect(issue(passed, 42)?.status).toBe("done");
});

it("gives a claimed issue to the first claimer only", () => {
  const claimed = act(act(EXAMPLE_TEAM_WORKSPACE, "alex", "claim", 40), "kai", "claim", 40);
  expect(issue(claimed, 40)?.assigneeId).toBe("alex");
});

it("asks every other teammate to check work someone reported and fixed alone", () => {
  let workspace = createTeamIssue(EXAMPLE_TEAM_WORKSPACE, {
    title: "Solo fix",
    acceptance: "",
    projectId: null,
    assigneeId: "alex",
    at,
  });
  workspace = act(act(workspace, "alex", "start", 43), "alex", "submit", 43, "Done");
  const queued = (viewerId: string) =>
    teamQueue({ ...workspace, viewerId }).some((candidate) => candidate.id === 43);
  expect([queued("alex"), queued("robin"), queued("sam")]).toEqual([false, true, true]);
});
