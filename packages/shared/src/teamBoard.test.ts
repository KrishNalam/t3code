import type { TeamIssueAction } from "@t3tools/contracts/team";
import { expect, it } from "vite-plus/test";

import {
  foldTeamBoard,
  type RawBoardEvent,
  teamActionCommand,
  teamIssueActions,
  teamIssueText,
  teamQueue,
} from "./teamBoard.ts";

const act = (by: string, action: TeamIssueAction, note = "") => {
  const { command, text } = teamActionCommand(action, note);
  return { type: command, by, task: 1, text };
};
const board = (viewer: string, members: string[], entries: Omit<RawBoardEvent, "id" | "ts">[]) => ({
  name: "team",
  viewer,
  members,
  ...foldTeamBoard(entries.map((entry, index) => ({ id: index + 1, ts: index, ...entry }))),
});
const task = {
  type: "task",
  by: "alex",
  text: teamIssueText({
    title: "Fix uploads",
    acceptance: "A 200 MB file finishes.\nErrors show.",
    project: "Atlas",
    assignee: null,
  }),
};

it("carries the review round trip and issue fields through Treehouse's own events", () => {
  const entries = [
    task,
    act("robin", "claim"),
    act("robin", "submit", "Uploaded three"),
    act("alex", "fail", "Still silent offline"),
  ];
  const sentBack = board("robin", ["alex", "robin"], entries);
  expect(sentBack.issues[0]).toEqual({
    id: 1,
    title: "Fix uploads",
    project: "Atlas",
    acceptance: "A 200 MB file finishes.\nErrors show.",
    reporter: "alex",
    assignee: "robin",
    status: "inProgress",
  });
  expect(sentBack.events[0]).toMatchObject({ kind: "fail", note: "Still silent offline" });

  const passed = board(
    "robin",
    ["alex", "robin"],
    [...entries, act("robin", "submit", "Shows it"), act("alex", "pass"), act("robin", "reopen")],
  );
  expect(passed.events.map((event) => event.kind).slice(0, 3)).toEqual([
    "reopen",
    "pass",
    "submit",
  ]);
  expect(passed.issues[0]).toMatchObject({ status: "open", assignee: null });
});

it("asks someone other than the worker to check, unless they are alone", () => {
  const submitted = [task, act("alex", "claim"), act("alex", "submit", "Done")];
  const check = (viewer: string, members: string[]) => {
    const view = board(viewer, members, submitted);
    return [teamIssueActions(view.issues[0]!, view).includes("pass"), teamQueue(view).length];
  };
  expect(check("alex", ["alex", "robin"])).toEqual([false, 0]);
  expect(check("robin", ["alex", "robin"])).toEqual([true, 1]);
  expect(check("alex", ["alex"])).toEqual([true, 1]);
});

it("lets people check what their own agent did", () => {
  const agent = { by: "alex", as: "t3:1234" };
  const view = board(
    "alex",
    ["alex", "robin"],
    [task, { ...act("alex", "claim"), ...agent }, { ...act("alex", "submit", "Ok"), ...agent }],
  );
  expect(teamIssueActions(view.issues[0]!, view)).toContain("pass");
  expect(teamQueue(view)).toHaveLength(1);
});
