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

export const TeamIssueAction = Schema.Literals([
  "claim",
  "submit",
  "block",
  "unblock",
  "release",
  "pass",
  "fail",
  "reopen",
]);
export type TeamIssueAction = typeof TeamIssueAction.Type;

export const TeamIssue = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  /** What has to be true for a teammate to pass it. */
  acceptance: Schema.String,
  project: Schema.String,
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
  kind: Schema.Literals(["create", "progress", "close", ...TeamIssueAction.literals]),
  note: Schema.String,
  atMs: Schema.Number,
});
export type TeamEvent = typeof TeamEvent.Type;

export const TeamBoard = Schema.Struct({
  name: Schema.String,
  viewer: Schema.String,
  members: Schema.Array(Schema.String),
  /** Newest first, like `events`. */
  issues: Schema.Array(TeamIssue),
  events: Schema.Array(TeamEvent),
});
export type TeamBoard = typeof TeamBoard.Type;

/** `board` is null when this account is on no team. */
export const TeamBoardResult = Schema.Struct({ board: Schema.NullOr(TeamBoard) });
export type TeamBoardResult = typeof TeamBoardResult.Type;

export const TeamIssueCreateInput = Schema.Struct({
  title: Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(120)),
  acceptance: Schema.String.check(Schema.isMaxLength(2_000)),
  project: Schema.String.check(Schema.isMaxLength(60)),
  assignee: Schema.NullOr(Schema.String),
});
export type TeamIssueCreateInput = typeof TeamIssueCreateInput.Type;

export const TeamIssueActInput = Schema.Struct({
  issueId: Schema.Number,
  action: TeamIssueAction,
  note: Schema.String.check(Schema.isMaxLength(2_000)),
});
export type TeamIssueActInput = typeof TeamIssueActInput.Type;

/** The board tool refused or could not run. */
export class TeamBoardError extends Schema.TaggedError<TeamBoardError>()("TeamBoardError", {
  reason: Schema.Literals(["unavailable", "refused"]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    return this.reason === "refused"
      ? "The team board refused this change. Someone may have changed the issue first."
      : "The team board could not be reached.";
  }
}
