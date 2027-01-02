import type { TeamIssueAction } from "@t3tools/contracts/team";
import { expect, it } from "vite-plus/test";

import {
  canOrderTeamIssue,
  concernsViewer,
  foldTeamBoard,
  isRoughIdea,
  nestTeamSteps,
  type RawBoardEvent,
  teamActionCommand,
  teamIssueActions,
  teamIssueText,
  teamNightOrderText,
  teamPlanNote,
  teamProjectRemovalText,
  teamProjectStage,
  teamProjectText,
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
  followed: [],
  ...foldTeamBoard(
    entries.map((entry, index) => ({ id: index + 1, ts: index, ...entry })),
    { viewer, members },
  ),
});
const task = {
  type: "task",
  by: "alex",
  text: teamIssueText({
    title: "Fix uploads",
    acceptance: "A 200 MB file finishes.\nErrors show.",
    project: "Atlas",
    workIn: "fix/uploads",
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
    workIn: "fix/uploads",
    acceptance: "A 200 MB file finishes.\nErrors show.",
    reporter: "alex",
    assignee: "robin",
    status: "inProgress",
    asked: null,
    parked: false,
    movedBy: sentBack.events[0]!.id,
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

it("leaves a check to whoever added the issue, until a teammate is asked by name", () => {
  const check = (viewer: string, note: string, members = ["alex", "robin"]) => {
    const view = board(viewer, members, [task, act("alex", "claim"), act("alex", "submit", note)]);
    const issue = view.issues[0]!;
    return [
      teamIssueActions(issue, view).includes("pass"),
      teamQueue(view).length,
      concernsViewer(issue, view),
    ];
  };
  expect(check("alex", "Done, see /home/robin/atlas")).toEqual([true, 1, true]);
  expect(check("robin", "Done, see /home/robin/atlas")).toEqual([false, 0, false]);
  expect(check("robin", "Done. Needs Robin's choice.")).toEqual([true, 1, true]);
  expect(check("alex", "@robin does it look right?")).toEqual([true, 0, true]);
  expect(check("robin", "Done", ["robin", "sam"])).toEqual([true, 0, false]);
});

it("keeps a question with the teammate until they answer", () => {
  const asked = [task, act("alex", "claim"), act("alex", "block", "@robin which color?")];
  const queue = (viewer: string, ...more: Omit<RawBoardEvent, "id" | "ts">[]) =>
    teamQueue(board(viewer, ["alex", "robin"], [...asked, ...more])).length;
  expect([queue("robin"), queue("alex")]).toEqual([1, 0]);
  const answer = act("robin", "answer", "Blue");
  expect([queue("robin", answer), queue("alex", answer)]).toEqual([0, 1]);
});

it("files small steps under the issue and project they belong to", () => {
  const step = (by: string, text: string) => ({ type: "task", by, text });
  const { issues } = board(
    "alex",
    ["alex", "robin"],
    [task, step("alex", "Check large files (#1)"), step("robin", "Look at #1 too")],
  );
  expect(issues.map(({ project }) => project)).toEqual(["Atlas", "Atlas", "Atlas"]);
  const { main, steps } = nestTeamSteps(issues);
  expect(main.map(({ id }) => id)).toEqual([3, 1]);
  expect(steps.get(1)?.map(({ id }) => id)).toEqual([2]);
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

it("lists the owner's newest version of a project, whatever others post about it", () => {
  const publish = (by: string, version: string) => ({
    type: "msg",
    by,
    text: teamProjectText({
      name: "Atlas",
      about: "Finds files",
      kind: "App",
      link: "https://example.com/atlas",
      version,
      setup: "Install it.\nLink: not a field here",
    }),
  });
  const remove = (by: string) => ({ type: "msg", by, text: teamProjectRemovalText("atlas") });
  const entries = [
    publish("alex", "1.0"),
    publish("alex", "1.1"),
    publish("robin", "9"),
    remove("robin"),
  ];
  expect(board("robin", ["alex", "robin"], entries).projects).toEqual([
    {
      name: "Atlas",
      owner: "alex",
      about: "Finds files",
      kind: "App",
      link: "https://example.com/atlas",
      version: "1.1",
      setup: "Install it.\nLink: not a field here",
      publishedAtMs: 1000,
      private: false,
    },
  ]);
  expect(board("alex", ["alex"], [...entries, remove("alex")]).projects).toEqual([]);
});

it("moves a planned project along as its link and version are filled in", () => {
  const stage = (link: string, version: string) => {
    const project = { name: "Atlas", about: "Finds files", kind: "", link, version, setup: "" };
    const post = { type: "msg", by: "alex", text: teamProjectText(project) };
    return board("alex", ["alex"], [post]).projects.map(teamProjectStage);
  };
  expect(stage("", "")).toEqual(["notStarted"]);
  expect(stage("~/atlas", "")).toEqual(["inProgress"]);
  expect(stage("~/atlas", "1.0")).toEqual(["ready"]);
});

it("makes a rough idea an issue once, and never rewrites what someone is working to", () => {
  const idea = { type: "task", by: "alex", text: "Faster uploads" };
  const plan = (acceptance: string) =>
    act("robin", "plan", teamPlanNote({ project: "Atlas", acceptance }));
  const view = (...entries: Omit<RawBoardEvent, "id" | "ts">[]) =>
    board("alex", ["alex", "robin"], [idea, ...entries]).issues[0]!;
  expect(isRoughIdea(view())).toBe(true);
  const planned = view(plan("A 1 GB file\ntakes a minute."), plan("Changed later"));
  expect(planned).toMatchObject({
    title: "Faster uploads",
    project: "Atlas",
    acceptance: "A 1 GB file\ntakes a minute.",
    status: "open",
  });
  expect(isRoughIdea(planned)).toBe(false);
});

it("keeps each person's newest night order, with what comes before the checks", () => {
  const order = (...texts: string[]) =>
    board(
      "alex",
      ["alex", "robin"],
      [
        { type: "msg", by: "robin", text: "[order] #9" },
        ...texts.map((text) => ({ type: "msg", by: "alex", text })),
        { type: "msg", by: "alex", text: "about the [order] #8" },
      ],
    ).nightOrder;
  const both = { beforeChecks: [5], afterChecks: [12, 3] };
  expect(teamNightOrderText(both)).toBe("[order] #5, nightly checks, #12, #3");
  expect(order("[order] #1", teamNightOrderText(both))).toEqual(both);
  expect(order("[order] #5, #2, #5")).toEqual({ beforeChecks: [], afterChecks: [5, 2] });
  const none = { beforeChecks: [], afterChecks: [] };
  expect(order()).toEqual(none);
  expect(order("[order] #1", teamNightOrderText(none))).toEqual(none);
});

it("knows which issues Dreaming passes over", () => {
  const issue = (...more: Omit<RawBoardEvent, "id" | "ts">[]) =>
    board("alex", ["alex", "robin"], [task, ...more]).issues[0]!;
  const parked = act("alex", "answer", "Parked: later");
  expect(issue(parked, act("alex", "answer", "a note")).parked).toBe(true);
  expect(issue(parked, act("alex", "answer", "Unparked")).parked).toBe(false);
  expect(issue(parked, act("robin", "claim")).parked).toBe(false);
  const mine = (...more: Omit<RawBoardEvent, "id" | "ts">[]) =>
    canOrderTeamIssue(issue(...more), { viewer: "alex" });
  expect([mine(), mine(act("alex", "claim")), mine(act("robin", "claim"))]).toEqual([
    true,
    true,
    false,
  ]);
  expect(canOrderTeamIssue(issue(), { viewer: "robin" })).toBe(false);
});

it("says an issue moved when it changes state or somebody is asked, not for a note", () => {
  const note = (text: string) => ({ type: "progress" as const, by: "robin", task: 1, text });
  const moved = (...events: readonly ReturnType<typeof act>[]) =>
    board("alex", ["alex", "robin"], [task, act("robin", "claim"), ...events]).issues[0]!.movedBy;
  const claimed = moved();
  expect(moved(note("Halfway"))).toBe(claimed);
  expect(moved(note("@alex which color?"))).toBeGreaterThan(claimed);
  expect(moved(act("robin", "submit", "Ready"))).toBeGreaterThan(claimed);
});
