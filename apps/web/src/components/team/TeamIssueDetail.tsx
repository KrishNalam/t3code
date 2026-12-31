/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamIssue, TeamIssueAction } from "@t3tools/contracts/team";
import {
  canLinkTeamIssue,
  findTeamProject,
  isRoughIdea,
  teamActionNeedsNote,
  teamIssueActions,
  teamPlanNote,
} from "@t3tools/shared/teamBoard";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { ProjectPicker } from "./NewIdeaForm";
import { commandError, displayName, ErrorNote, Field, LinkOrPath } from "./teamDisplay";
import { IssueHistory } from "./TeamUpdates";
import { teamEnvironment } from "./useTeamBoard";
import { useTeamChat } from "./useTeamChat";

const ACTION_LABELS: Record<TeamIssueAction, string> = {
  claim: "Claim",
  submit: "Send for check",
  block: "Mark blocked",
  unblock: "Resume work",
  release: "Release",
  pass: "Pass",
  fail: "Send back",
  reopen: "Reopen",
  link: "Save",
  plan: "Make it an issue",
};

export function TeamIssueDetail({
  issue,
  board,
  environmentId,
}: {
  issue: TeamIssue;
  board: TeamBoard;
  environmentId: EnvironmentId;
}) {
  const noteId = useId();
  const act = useAtomCommand(teamEnvironment.act, { reportFailure: false });
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actions = teamIssueActions(issue, board);
  const project = findTeamProject(board.projects, issue.project);
  const { startIssue } = useTeamChat(environmentId);
  const run = async (action: TeamIssueAction) => {
    setSaving(true);
    setError(null);
    const result = await act({ environmentId, input: { issueId: issue.id, action, note } });
    setSaving(false);
    if (result._tag === "Failure") setError(commandError(result));
    // Keeps what was typed while this saved.
    else setNote((current) => (current === note ? "" : current));
  };
  return (
    <div className="flex flex-col gap-4 text-sm">
      {issue.acceptance ? (
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">Done when</h3>
          <p className="whitespace-pre-wrap break-words" dir="auto">
            {issue.acceptance}
          </p>
        </div>
      ) : null}
      {isRoughIdea(issue) ? (
        <PlanIdea issue={issue} board={board} environmentId={environmentId} />
      ) : null}
      <WorkPlace issue={issue} board={board} environmentId={environmentId} />
      <IssueHistory events={board.events.filter((event) => event.issueId === issue.id)} />
      {actions.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {issue.status === "review"
            ? "Someone else on the team has to check this."
            : issue.status === "done"
              ? `Only ${displayName(issue.assignee ?? "")} can reopen this.`
              : `${displayName(issue.assignee ?? "")} is on this.`}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {actions.some(teamActionNeedsNote) ? (
            <>
              <Label htmlFor={noteId}>Note for the team</Label>
              <Textarea
                id={noteId}
                value={note}
                maxLength={2000}
                onChange={(event) => setNote(event.target.value)}
                placeholder="What you did, what you saw, or what's in the way"
              />
            </>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {actions.map((action, index) => (
              <Button
                key={action}
                size="sm"
                variant={index === 0 ? "default" : "outline"}
                disabled={saving || (teamActionNeedsNote(action) && note.trim() === "")}
                onClick={() => void run(action)}
              >
                {ACTION_LABELS[action]}
              </Button>
            ))}
            {issue.status === "open" || issue.status === "assigned" ? (
              <Button size="sm" variant="outline" onClick={() => void startIssue(issue, project)}>
                Give to an agent
              </Button>
            ) : null}
          </div>
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** Fills in what a rough idea is missing, so anyone can pick it up. */
function PlanIdea({
  issue,
  board,
  environmentId,
}: {
  issue: TeamIssue;
  board: TeamBoard;
  environmentId: EnvironmentId;
}) {
  const id = useId();
  const act = useAtomCommand(teamEnvironment.act, { reportFailure: false });
  const [editing, setEditing] = useState(false);
  const [project, setProject] = useState(issue.project);
  const [acceptance, setAcceptance] = useState(issue.acceptance);
  const [error, setError] = useState<string | null>(null);
  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-48 flex-1 text-muted-foreground">
          {`Rough idea. It still needs ${[
            ...(issue.project ? [] : ["a project"]),
            ...(issue.acceptance ? [] : ["a clear finish"]),
          ].join(" and ")}.`}
        </p>
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          {ACTION_LABELS.plan}
        </Button>
      </div>
    );
  }
  const save = async () => {
    const result = await act({
      environmentId,
      input: { issueId: issue.id, action: "plan", note: teamPlanNote({ project, acceptance }) },
    });
    setError(result._tag === "Failure" ? commandError(result) : null);
  };
  const complete = project !== "" && acceptance.trim() !== "";
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (complete) void save();
      }}
    >
      <ProjectPicker board={board} initial={issue.project} onChange={setProject} />
      <Field id={`${id}-acceptance`} label="Done when">
        <Textarea
          id={`${id}-acceptance`}
          value={acceptance}
          maxLength={1900}
          onChange={(event) => setAcceptance(event.target.value)}
          placeholder="What a teammate should see when they check it"
        />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={!complete}>
          {ACTION_LABELS.plan}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function WorkPlace({
  issue,
  board,
  environmentId,
}: {
  issue: TeamIssue;
  board: TeamBoard;
  environmentId: EnvironmentId;
}) {
  const id = useId();
  const act = useAtomCommand(teamEnvironment.act, { reportFailure: false });
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const place = issue.workIn || findTeamProject(board.projects, issue.project)?.link || "";
  const save = async (note: string) => {
    const result = await act({
      environmentId,
      input: { issueId: issue.id, action: "link", note },
    });
    if (result._tag === "Failure") return setError(commandError(result));
    setError(null);
    setDraft(null);
  };
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-xs font-medium text-muted-foreground">Where to work</h3>
      {draft === null ? (
        <div className="flex flex-wrap items-center gap-2">
          {place ? (
            <LinkOrPath value={place} />
          ) : (
            <span className="text-muted-foreground">
              {issue.project ? "Not set yet" : "Nowhere yet: it has no project"}
            </span>
          )}
          {canLinkTeamIssue(issue, board) ? (
            <Button size="xs" variant="ghost" onClick={() => setDraft(issue.workIn)}>
              {place ? "Change" : "Add"}
            </Button>
          ) : null}
        </div>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim() !== "") void save(draft);
          }}
        >
          <div className="min-w-48 flex-1">
            <Input
              id={id}
              aria-label="Where to work"
              value={draft}
              maxLength={300}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Branch, folder or link"
            />
          </div>
          <Button size="sm" type="submit" disabled={draft.trim() === ""}>
            {ACTION_LABELS.link}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </form>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
