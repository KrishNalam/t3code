import {
  type PersonalChangeInput,
  type PersonalList as PersonalListData,
  TeamBoardError,
  type TeamSeenInput,
} from "@t3tools/contracts/team";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { changePersonalList, parsePersonalList } from "@t3tools/shared/personalList";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";

/** This account's own to-dos and goals, in a file its agents can edit too. Teammates never see it. */
export class PersonalList extends Context.Service<
  PersonalList,
  {
    readonly read: Effect.Effect<PersonalListData, TeamBoardError>;
    readonly change: (input: PersonalChangeInput) => Effect.Effect<void, TeamBoardError>;
    /** What the person has dealt with on For you, on any of their devices. */
    readonly seen: Effect.Effect<readonly string[], TeamBoardError>;
    readonly setSeen: (input: TeamSeenInput) => Effect.Effect<void, TeamBoardError>;
  }
>()("t3/team/PersonalList") {}

/** Long after anything on For you has left by itself. */
const SEEN_FOR_MS = 180 * 86_400_000;
/** Each key with when it was marked. */
const Seen = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Number));
const decodeSeen = Schema.decodeEffect(Seen);
const encodeSeen = Schema.encodeEffect(Seen);

const listUnavailable = (cause: unknown) =>
  new TeamBoardError({ reason: "listUnavailable", cause });

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const directory = path.join(baseDir, "briefing");
  const listPath = path.join(directory, "my-list.md");
  const seenPath = path.join(directory, "seen.json");
  const changes = yield* Semaphore.make(1);

  // Fails on a file it can't read, so a change never replaces it with an empty one.
  const readOr = (filePath: string, missing: string) =>
    fileSystem.readFileString(filePath).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === "NotFound",
        () => Effect.succeed(missing),
      ),
      Effect.mapError(listUnavailable),
    );
  const save = (filePath: string, contents: string) =>
    fileSystem
      .makeDirectory(directory, { recursive: true })
      .pipe(
        Effect.andThen(writeFileStringAtomically({ filePath, contents })),
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
        Effect.mapError(listUnavailable),
      );
  const readText = readOr(listPath, "");
  const readSeen = readOr(seenPath, "{}").pipe(
    Effect.flatMap((text) => decodeSeen(text).pipe(Effect.mapError(listUnavailable))),
  );

  const change = Effect.fn("PersonalList.change")(function* ({
    before,
    after,
  }: PersonalChangeInput) {
    const contents = changePersonalList(yield* readText, before, after);
    if (contents === null) return yield* new TeamBoardError({ reason: "listChanged" });
    yield* save(listPath, contents);
  }, changes.withPermits(1));

  const setSeen = Effect.fn("PersonalList.setSeen")(function* ({ keys, seen }: TeamSeenInput) {
    const now = yield* Clock.currentTimeMillis;
    const changed = new Set(keys);
    const kept = Object.entries(yield* readSeen).filter(
      ([key, at]) => !changed.has(key) && now - at < SEEN_FOR_MS,
    );
    const added = seen ? keys.map((key) => [key, now] as const) : [];
    const contents = yield* encodeSeen(Object.fromEntries([...kept, ...added])).pipe(
      Effect.mapError(listUnavailable),
    );
    yield* save(seenPath, contents);
  }, changes.withPermits(1));

  return PersonalList.of({
    read: readText.pipe(Effect.map(parsePersonalList), Effect.withSpan("PersonalList.read")),
    change,
    seen: readSeen.pipe(Effect.map(Object.keys), Effect.withSpan("PersonalList.seen")),
    setSeen,
  });
});

export const layer = Layer.effect(PersonalList, make);
