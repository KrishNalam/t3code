import {
  type PersonalChangeInput,
  type PersonalList as PersonalListData,
  TeamBoardError,
} from "@t3tools/contracts/team";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { changePersonalList, parsePersonalList } from "@t3tools/shared/personalList";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";

/** This account's own to-dos and goals, in a file its agents can edit too. Teammates never see it. */
export class PersonalList extends Context.Service<
  PersonalList,
  {
    readonly read: Effect.Effect<PersonalListData, TeamBoardError>;
    readonly change: (input: PersonalChangeInput) => Effect.Effect<void, TeamBoardError>;
  }
>()("t3/team/PersonalList") {}

const listUnavailable = (cause: unknown) =>
  new TeamBoardError({ reason: "listUnavailable", cause });

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const directory = path.join(baseDir, "briefing");
  const filePath = path.join(directory, "my-list.md");
  const changes = yield* Semaphore.make(1);

  // Fails on a file it can't read, so a change never replaces it with an empty list.
  const readText = fileSystem.readFileString(filePath).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => Effect.succeed(""),
    ),
    Effect.mapError(listUnavailable),
  );

  const change = Effect.fn("PersonalList.change")(function* ({
    before,
    after,
  }: PersonalChangeInput) {
    const contents = changePersonalList(yield* readText, before, after);
    if (contents === null) return yield* new TeamBoardError({ reason: "listChanged" });
    yield* fileSystem
      .makeDirectory(directory, { recursive: true })
      .pipe(
        Effect.andThen(writeFileStringAtomically({ filePath, contents })),
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.mapError(listUnavailable),
      );
  }, changes.withPermits(1));

  return PersonalList.of({
    read: readText.pipe(Effect.map(parsePersonalList), Effect.withSpan("PersonalList.read")),
    change,
  });
});

export const layer = Layer.effect(PersonalList, make);
