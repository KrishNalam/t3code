import {
  TeamBoardError,
  TeamProject,
  type TeamBoard as TeamBoardData,
  type TeamIssueActInput,
  type TeamIssueCreateInput,
  type TeamNightOrder,
  type TeamProjectPublishInput,
  type TeamProjectFollowInput,
  type TeamProjectRemoveInput,
} from "@t3tools/contracts/team";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import {
  canLinkTeamIssue,
  findTeamProject,
  foldTeamBoard,
  isFollowed,
  isRoughIdea,
  isTeamPlanNote,
  teamActionCommand,
  teamActionNeedsNote,
  teamIssueActions,
  teamIssueText,
  teamNightOrderText,
  teamProjectRemovalText,
  teamProjectText,
  teamUser,
} from "@t3tools/shared/teamBoard";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as NodeOS from "node:os";

import * as ServerConfig from "../config.ts";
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
    /** Adds one of the viewer's projects or replaces it, for the team or only for themselves. */
    readonly publishProject: (
      input: TeamProjectPublishInput,
    ) => Effect.Effect<void, TeamBoardError>;
    readonly removeProject: (input: TeamProjectRemoveInput) => Effect.Effect<void, TeamBoardError>;
    readonly followProject: (input: TeamProjectFollowInput) => Effect.Effect<void, TeamBoardError>;
    /** Replaces the order Dreaming works through the viewer's issues. */
    readonly setNightOrder: (input: TeamNightOrder) => Effect.Effect<void, TeamBoardError>;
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
const PrivateProjects = Schema.fromJsonString(Schema.Array(TeamProject));
const decodePrivateProjects = Schema.decodeEffect(PrivateProjects);
const encodePrivateProjects = Schema.encodeEffect(PrivateProjects);
const FollowedProjects = Schema.fromJsonString(Schema.Array(Schema.String));
const decodeFollowed = Schema.decodeEffect(FollowedProjects);
const encodeFollowed = Schema.encodeEffect(FollowedProjects);
const decodeTeamList = Schema.decodeEffect(TeamList);
const decodeTeamSummary = Schema.decodeEffect(TeamSummary);
const decodeRawEvent = Schema.decodeOption(RawEvent);

const isSpawnError = Schema.is(ProcessRunner.ProcessSpawnError);

const unavailable = (cause: unknown) => new TeamBoardError({ reason: "unavailable", cause });

const make = Effect.gen(function* () {
  const runner = yield* ProcessRunner.ProcessRunner;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const privatePath = path.join(stateDir, "team-private-projects.json");
  const followedPath = path.join(stateDir, "team-followed-projects.json");
  const projectChanges = yield* Semaphore.make(1);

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

  const readShared = Effect.gen(function* () {
    const current = yield* team;
    if (current === null) return null;
    const text = yield* fileSystem.readFileString(current.file).pipe(Effect.mapError(unavailable));
    const events = text.split("\n").flatMap((line) => Option.toArray(decodeRawEvent(line)));
    const { name, viewer, members } = current;
    const folded = foldTeamBoard(events, { viewer, members });
    return { name, viewer, members, ...folded, followed: [] };
  });

  // Fails on a file it can't read, so a change never replaces it with an empty list.
  const readPrivate = fileSystem.readFileString(privatePath).pipe(
    Effect.flatMap(decodePrivateProjects),
    Effect.catchIf(
      (error) => error._tag === "PlatformError" && error.reason._tag === "NotFound",
      () => Effect.succeed([]),
    ),
    Effect.mapError(unavailable),
  );

  const readFollowed = fileSystem.readFileString(followedPath).pipe(
    Effect.flatMap(decodeFollowed),
    Effect.catchIf(
      (error) => error._tag === "PlatformError" && error.reason._tag === "NotFound",
      () => Effect.succeed([]),
    ),
    Effect.mapError(unavailable),
  );

  const read = Effect.gen(function* () {
    const shared = yield* readShared;
    if (shared === null) return null;
    const kept = yield* readPrivate.pipe(
      Effect.catch((error) =>
        Effect.logWarning("private projects not readable", error).pipe(Effect.as([])),
      ),
    );
    // One of the viewer's that is still on the board shows as public, because teammates see it.
    const hidden = kept.filter(
      ({ name }) => findTeamProject(shared.projects, name)?.owner !== shared.viewer,
    );
    const projects = [...shared.projects, ...hidden].toSorted((a, b) =>
      a.name.localeCompare(b.name),
    );
    const followed = yield* readFollowed.pipe(
      Effect.catch((error) =>
        Effect.logWarning("followed projects not readable", error).pipe(Effect.as([])),
      ),
    );
    return { ...shared, projects, followed };
  }).pipe(Effect.withSpan("TeamBoard.read"));

  const requireBoard = Effect.gen(function* () {
    return (yield* read) ?? (yield* new TeamBoardError({ reason: "unavailable" }));
  });
  const requireShared = Effect.gen(function* () {
    return (yield* readShared) ?? (yield* new TeamBoardError({ reason: "unavailable" }));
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

  const setNightOrder = Effect.fn("TeamBoard.setNightOrder")(function* (input: TeamNightOrder) {
    const board = yield* requireShared;
    const ids = [...input.beforeChecks, ...input.afterChecks];
    const mine = new Set(
      board.issues
        .filter(({ reporter }) => teamUser(reporter) === board.viewer)
        .map(({ id }) => id),
    );
    if (new Set(ids).size < ids.length || !ids.every((id) => mine.has(id))) {
      return yield* new TeamBoardError({ reason: "refused" });
    }
    yield* box(["--team", board.name, "post", "--", teamNightOrderText(input)]);
  });

  const savePrivate = (projects: readonly TeamProject[]) =>
    encodePrivateProjects(projects).pipe(
      Effect.flatMap((contents) => writeFileStringAtomically({ filePath: privatePath, contents })),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
      Effect.mapError(unavailable),
    );

  const publishProject = Effect.fn("TeamBoard.publishProject")(function* (
    input: TeamProjectPublishInput,
  ) {
    const shared = yield* requireShared;
    const kept = yield* readPrivate;
    const onBoard = findTeamProject(shared.projects, input.name);
    if (onBoard && onBoard.owner !== shared.viewer) {
      return yield* new TeamBoardError({ reason: "refused" });
    }
    const others = kept.filter((project) => project !== findTeamProject(kept, input.name));
    const post = (text: string) => box(["--team", shared.name, "post", "--", text]);
    if (input.private ?? others.length < kept.length) {
      const publishedAtMs = yield* Clock.currentTimeMillis;
      yield* savePrivate([
        ...others,
        { ...input, owner: shared.viewer, publishedAtMs, private: true },
      ]);
      if (onBoard) yield* post(teamProjectRemovalText(input.name));
      return;
    }
    yield* post(teamProjectText(input));
    if (others.length < kept.length) yield* savePrivate(others);
  }, projectChanges.withPermits(1));

  const removeProject = Effect.fn("TeamBoard.removeProject")(function* ({
    name,
  }: TeamProjectRemoveInput) {
    const shared = yield* requireShared;
    const kept = yield* readPrivate;
    const mine = findTeamProject(kept, name);
    const onBoard = findTeamProject(shared.projects, name)?.owner === shared.viewer;
    if (!mine && !onBoard) return yield* new TeamBoardError({ reason: "refused" });
    if (onBoard) yield* box(["--team", shared.name, "post", "--", teamProjectRemovalText(name)]);
    if (mine) yield* savePrivate(kept.filter((project) => project !== mine));
  }, projectChanges.withPermits(1));

  const followProject = Effect.fn("TeamBoard.followProject")(function* ({
    name,
    follow,
  }: TeamProjectFollowInput) {
    const others = (yield* readFollowed).filter(
      (other) => !isFollowed({ followed: [name] }, other),
    );
    yield* encodeFollowed(follow ? [...others, name] : others).pipe(
      Effect.flatMap((contents) => writeFileStringAtomically({ filePath: followedPath, contents })),
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
      Effect.mapError(unavailable),
    );
  }, projectChanges.withPermits(1));

  return TeamBoard.of({
    read,
    create,
    act,
    publishProject,
    removeProject,
    followProject,
    setNightOrder,
  });
});

export const layer = Layer.effect(TeamBoard, make).pipe(Layer.provide(ProcessRunner.layer));
