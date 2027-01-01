import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { EnvironmentId, ThreadId } from "./baseSchemas.ts";

export const TeamIssueStatus = Schema.Literals([
  "open",
  "assigned",
  "inProgress",
  "blocked",
  "review",
  "done",
]);
export type TeamIssueStatus = typeof TeamIssueStatus.Type;

export const TeamIssueAction = Schema.Literals([
  "claim",
  "submit",
  "block",
  "unblock",
  "release",
  "pass",
  "fail",
  "reopen",
  /** Says where the work happens. */
  "link",
  /** Gives a rough idea the project and requirements that make it an issue. */
  "plan",
]);
export type TeamIssueAction = typeof TeamIssueAction.Type;

export const TeamIssue = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  /** What has to be true for a teammate to pass it. */
  acceptance: Schema.String,
  /** Empty for a new idea that belongs to no project yet. */
  project: Schema.String,
  /** A branch, folder or link. Older servers omit it. */
  workIn: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
  /** People and agents are `user` or `user/agent`. */
  reporter: Schema.String,
  assignee: Schema.NullOr(Schema.String),
  status: TeamIssueStatus,
});
export type TeamIssue = typeof TeamIssue.Type;

export const TeamEvent = Schema.Struct({
  id: Schema.Number,
  issueId: Schema.Number,
  actor: Schema.String,
  /** `progress` is a note; `close` is a worker finishing without a check. */
  kind: Schema.Literals([
    "create",
    "progress",
    "close",
    "claim",
    "submit",
    "block",
    "unblock",
    "release",
    "pass",
    "fail",
    "reopen",
  ]),
  note: Schema.String,
  atMs: Schema.Number,
});
export type TeamEvent = typeof TeamEvent.Type;

/** Something a member works on or plans to, and its stable version once it has one. */
export const TeamProject = Schema.Struct({
  name: Schema.String,
  /** The account that published it; only they can change it. */
  owner: Schema.String,
  about: Schema.String,
  kind: Schema.String,
  /** A repository or page, or a folder. Empty until the project is started. */
  link: Schema.String,
  /** Empty until there is a version others can use. */
  version: Schema.String,
  setup: Schema.String,
  publishedAtMs: Schema.Number,
  /** Kept on the viewer's own server, never on the board teammates can read. */
  private: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
  /** The team it is shared with. Empty when private, or from an older server. */
  team: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
});
export type TeamProject = typeof TeamProject.Type;

export const TeamBoard = Schema.Struct({
  /** The team whose issues these are. Projects can come from the viewer's other teams too. */
  name: Schema.String,
  viewer: Schema.String,
  members: Schema.Array(Schema.String),
  /** Newest first, like `events`. */
  issues: Schema.Array(TeamIssue),
  events: Schema.Array(TeamEvent),
  /** This team's, then other teams', then private ones, each by name. Older servers omit them. */
  projects: Schema.Array(TeamProject).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  /** Every team the viewer is on, this one first. Older servers omit them. */
  teams: Schema.Array(
    Schema.Struct({ name: Schema.String, members: Schema.Array(Schema.String) }),
  ).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
});
export type TeamBoard = typeof TeamBoard.Type;

export const TeamAlertThread = Schema.Struct({ environmentId: EnvironmentId, threadId: ThreadId });
export type TeamAlertThread = typeof TeamAlertThread.Type;

export const PersonalSection = Schema.Literals(["goals", "today", "later"]);
export type PersonalSection = typeof PersonalSection.Type;

const LocalDay = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));

/** A to-do or goal only the viewer sees. It is kept on their own server, never on the board. */
export const PersonalItem = Schema.Struct({
  section: PersonalSection,
  /** No limit: agents edit the file by hand, and one long line must not hide the whole list. */
  text: Schema.String,
  due: Schema.NullOr(LocalDay),
  done: Schema.Boolean,
  doneOn: Schema.NullOr(LocalDay),
});
export type PersonalItem = typeof PersonalItem.Type;
export const PersonalList = Schema.Array(PersonalItem);
export type PersonalList = typeof PersonalList.Type;

/** Adds (`before` null), removes (`after` null) or replaces one item. */
export const PersonalChangeInput = Schema.Struct({
  before: Schema.NullOr(PersonalItem),
  after: Schema.NullOr(PersonalItem),
});
export type PersonalChangeInput = typeof PersonalChangeInput.Type;

export const TeamBoardResult = Schema.Struct({
  /** Older servers omit it. */
  personal: Schema.optionalKey(PersonalList),
  briefing: Schema.optionalKey(
    Schema.Struct({
      applications: Schema.Array(
        Schema.Struct({ date: Schema.String, company: Schema.String, role: Schema.String }),
      ),
      toApply: Schema.Array(
        Schema.Struct({
          company: Schema.String,
          role: Schema.String,
          link: Schema.NullOr(Schema.String),
        }),
      ),
      hackathons: Schema.String,
      today: Schema.String,
    }),
  ),
  /** Null when this account is on no team. */
  board: Schema.NullOr(TeamBoard),
  /** The conversation told about issues that start waiting on the viewer. */
  alertThread: Schema.NullOr(TeamAlertThread),
  /** Environments on this machine, whose conversations can be told. */
  alertEnvironmentIds: Schema.Array(EnvironmentId),
});
export type TeamBoardResult = typeof TeamBoardResult.Type;

export const TeamIssueCreateInput = Schema.Struct({
  /** As long as a to-do in Later, which can be shared as an idea. */
  title: Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(500)),
  acceptance: Schema.String.check(Schema.isMaxLength(2_000)),
  project: Schema.String.check(Schema.isMaxLength(60)),
  workIn: Schema.optional(Schema.String.check(Schema.isMaxLength(300))),
  assignee: Schema.NullOr(Schema.String),
});
export type TeamIssueCreateInput = typeof TeamIssueCreateInput.Type;

export const TeamIssueActInput = Schema.Struct({
  issueId: Schema.Number,
  action: TeamIssueAction,
  note: Schema.String.check(Schema.isMaxLength(2_000)),
});
export type TeamIssueActInput = typeof TeamIssueActInput.Type;

const teamProjectName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(60));

export const TeamProjectPublishInput = Schema.Struct({
  name: teamProjectName,
  about: Schema.String.check(Schema.isMaxLength(200)),
  kind: Schema.String.check(Schema.isMaxLength(40)),
  link: Schema.Trimmed.check(Schema.isMaxLength(300)),
  version: Schema.Trimmed.check(Schema.isMaxLength(60)),
  setup: Schema.String.check(Schema.isMaxLength(2_000)),
  /** Left out: stays as it is, and a new project is public. */
  private: Schema.optional(Schema.Boolean),
  /** Moves a shared project to this team. Left out: stays where it is, or the board's own team. */
  team: Schema.optional(Schema.String),
});
export type TeamProjectPublishInput = typeof TeamProjectPublishInput.Type;

export const TeamProjectRemoveInput = Schema.Struct({
  name: teamProjectName,
  /** Left out: removed everywhere the viewer added it. */
  team: Schema.optional(Schema.String),
});
export type TeamProjectRemoveInput = typeof TeamProjectRemoveInput.Type;

export const TeamAlertThreadInput = Schema.Struct({ thread: Schema.NullOr(TeamAlertThread) });
export type TeamAlertThreadInput = typeof TeamAlertThreadInput.Type;

/** The board tool refused or could not run. */
export class TeamBoardError extends Schema.TaggedError<TeamBoardError>()("TeamBoardError", {
  reason: Schema.Literals([
    "unavailable",
    "refused",
    "threadUnreachable",
    "listChanged",
    "listUnavailable",
  ]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    switch (this.reason) {
      case "refused":
        return "The team board refused this change. Someone may have changed the issue first.";
      case "listChanged":
        return "This item changed somewhere else first. Try again.";
      case "listUnavailable":
        return "Your list could not be read or saved.";
      case "threadUnreachable":
        return "That conversation could not be reached.";
      case "unavailable":
        return "The team board could not be reached.";
    }
  }
}
