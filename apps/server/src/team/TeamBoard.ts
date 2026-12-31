import {
  TeamBoardError,
  type TeamBoard as TeamBoardData,
  type TeamIssueActInput,
  type TeamIssueCreateInput,
  type TeamProjectPublishInput,
  type TeamProjectRemoveInput,
} from "@t3tools/contracts/team";
import {
  canLinkTeamIssue,
  findTeamProject,
  foldTeamBoard,
  isRoughIdea,
  isTeamPlanNote,
  teamActionCommand,
  teamActionNeedsNote,
  teamIssueActions,
  teamIssueText,
  teamProjectRemovalText,
  teamProjectText,
} from "@t3tools/shared/teamBoard";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as NodeOS from "node:os";

import * as ProcessRunner from "../processRunner.ts";

/**
 * Treehouse's team board. `box team` makes every change, so its lock and membership checks hold;
 * reading goes to the board file it names, because its own summary leaves out most of the history.
 */
export class TeamBoard extends Context.Service<
  TeamBoard,
  {
    /** Null when this account is on no team, or the machine has no `box`. */
    readonly read: Effect.Effect<TeamBoardData | null, TeamBoardError>;
    readonly create: (input: TeamIssueCreateInput) => Effect.Effect<void, TeamBoardError>;
    readonly act: (input: TeamIssueActInput) => Effect.Effect<void, TeamBoardError>;
    /** Lists a stable version for the team, or replaces the viewer's own earlier one. */
    readonly publishProject: (
      input: TeamProjectPublishInput,
    ) => Effect.Effect<void, TeamBoardError>;
    readonly removeProject: (input: TeamProjectRemoveInput) => Effect.Effect<void, TeamBoardError>;
  }
>()("t3/team/TeamBoard") {}

const TeamList = Schema.fromJsonString(Schema.Struct({ teams: Schema.Array(Schema.String) }));
const TeamSummary = Schema.fromJsonString(
  Schema.Struct({ dir: Schema.String, members: Schema.Array(Schema.String) }),
);
const RawEvent = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.Number,
    ts: Schema.Number,
    type: Schema.String,
    by: Schema.String,
    as: Schema.optional(Schema.String),
    text: Schema.optional(Schema.String),
    to: Schema.optional(Schema.String),
    task: Schema.optional(Schema.Number),
  }),
);
const decodeTeamList = Schema.decodeEffect(TeamList);
const decodeTeamSummary = Schema.decodeEffect(TeamSummary);
const decodeRawEvent = Schema.decodeOption(RawEvent);

const isSpawnError = Schema.is(ProcessRunner.ProcessSpawnError);

const unavailable = (cause: unknown) => new TeamBoardError({ reason: "unavailable", cause });

const make = Effect.gen(function* () {
  const runner = yield* ProcessRunner.ProcessRunner;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  // An empty label signs as the person. A server started from a T3 thread would sign as that thread.
  const box = Effect.fn("TeamBoard.box")(function* (args: readonly string[]) {
    const result = yield* runner
      .run({ command: "box", args: ["team", "--json", "--as", "", ...args], timeout: "15 seconds" })
      .pipe(Effect.mapError(unavailable));
    if (result.code !== 0) return yield* new TeamBoardError({ reason: "refused" });
    return result.stdout;
  });

  // Finding the team starts a process; the board itself is read from its file every few seconds.
  const team = yield* Effect.cachedWithTTL(
    Effect.gen(function* () {
      const { teams } = yield* box(["ls"]).pipe(
        Effect.flatMap(decodeTeamList),
        Effect.catchIf(
          (error) => isSpawnError(error.cause),
          () => Effect.succeed({ teams: [] }),
        ),
      );
      const name = teams[0];
      if (name === undefined) return null;
      const summary = yield* box(["--team", name, "summary"]).pipe(
        Effect.flatMap(decodeTeamSummary),
      );
      const viewer = yield* Effect.sync(() => NodeOS.userInfo().username);
      const members = summary.members.length > 0 ? summary.members : [viewer];
      return { name, viewer, members, file: path.join(summary.dir, "board.jsonl") };
    }).pipe(Effect.mapError(unavailable)),
    "1 minute",
  );

  const read = Effect.gen(function* () {
    const current = yield* team;
    if (current === null) return null;
    const text = yield* fileSystem.readFileString(current.file).pipe(Effect.mapError(unavailable));
    const events = text.split("\n").flatMap((line) => Option.toArray(decodeRawEvent(line)));
    const { name, viewer, members } = current;
    return { name, viewer, members, ...foldTeamBoard(events) };
  }).pipe(Effect.withSpan("TeamBoard.read"));

  const requireBoard = Effect.gen(function* () {
    return (yield* read) ?? (yield* new TeamBoardError({ reason: "unavailable" }));
  });

  const create = Effect.fn("TeamBoard.create")(function* (input: TeamIssueCreateInput) {
    const board = yield* requireBoard;
    if (input.assignee !== null && !board.members.includes(input.assignee)) {
      return yield* new TeamBoardError({ reason: "refused" });
    }
    const assign = input.assignee === null ? [] : ["--for", input.assignee];
    yield* box(["--team", board.name, "task", ...assign, "--", teamIssueText(input)]);
  });

  const act = Effect.fn("TeamBoard.act")(function* (input: TeamIssueActInput) {
    const board = yield* requireBoard;
    const issue = board.issues.find((candidate) => candidate.id === input.issueId);
    const note = input.note.trim();
    if (
      !issue ||
      !(input.action === "link"
        ? canLinkTeamIssue(issue, board)
        : input.action === "plan"
          ? isRoughIdea(issue) && isTeamPlanNote(note)
          : teamIssueActions(issue, board).includes(input.action)) ||
      (teamActionNeedsNote(input.action) && note === "")
    ) {
      return yield* new TeamBoardError({ reason: "refused" });
    }
    const { command, text } = teamActionCommand(input.action, note);
    const textArgs = text === "" ? [] : ["--", text];
    yield* box(["--team", board.name, command, String(issue.id), ...textArgs]);
  });

  const publishProject = Effect.fn("TeamBoard.publishProject")(function* (
    input: TeamProjectPublishInput,
  ) {
    const board = yield* requireBoard;
    const owner = findTeamProject(board.projects, input.name)?.owner ?? board.viewer;
    if (owner !== board.viewer) return yield* new TeamBoardError({ reason: "refused" });
    yield* box(["--team", board.name, "post", "--", teamProjectText(input)]);
  });

  const removeProject = Effect.fn("TeamBoard.removeProject")(function* ({
    name,
  }: TeamProjectRemoveInput) {
    const board = yield* requireBoard;
    if (findTeamProject(board.projects, name)?.owner !== board.viewer) {
      return yield* new TeamBoardError({ reason: "refused" });
    }
    yield* box(["--team", board.name, "post", "--", teamProjectRemovalText(name)]);
  });

  return TeamBoard.of({ read, create, act, publishProject, removeProject });
});

export const layer = Layer.effect(TeamBoard, make).pipe(Layer.provide(ProcessRunner.layer));
