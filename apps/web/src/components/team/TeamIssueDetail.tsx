/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamIssue, TeamIssueAction } from "@t3tools/contracts/team";
import {
  canLinkTeamIssue,
  findTeamProject,
  isRoughIdea,
  nestTeamSteps,
  teamActionNeedsNote,
  teamIssueActions,
  teamPlanNote,
  teamUser,
} from "@t3tools/shared/teamBoard";
import { useId, useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { ProjectPicker } from "./NewIdeaForm";
import { nightPlace } from "./NightOrder";
import { DetailColumns, DetailSection, ListRow } from "./SplitView";
import {
  commandError,
  displayName,
  ErrorNote,
  Field,
  LinkOrPath,
  projectLabel,
  ProjectTag,
  splitTitle,
  STATUS,
  StatusDot,
} from "./teamDisplay";
import { IssueHistory } from "./TeamUpdates";
import { teamEnvironment } from "./useTeamBoard";
import { useTeamChat } from "./useTeamChat";

const ACTION_LABELS: Record<TeamIssueAction, string> = {
  claim: "Claim",
  submit: "Send for check",
  block: "Mark blocked",
  unblock: "Resume work",
  release: "Release",
  pass: "Approve and close",
  fail: "Send back",
  answer: "Answer",
  reopen: "Reopen",
  link: "Save",
  plan: "Make it an issue",
};

const NOTE_LABELS: Partial<Record<TeamIssueAction, string>> = {
  submit: "What you did, and how to check it",
  block: "What's in the way",
  fail: "What's still wrong",
  answer: "Your answer",
};

export function TeamIssueDetail({
  issue,
  board,
  environmentId,
  onOpen,
}: {
  issue: TeamIssue;
  board: TeamBoard;
  environmentId: EnvironmentId;
  onOpen: (issue: number) => void;
}) {
  const { heading, body } = splitTitle(issue.title);
  const steps = nestTeamSteps(board.issues).steps.get(issue.id) ?? [];
  const night = nightPlace(issue, board);
  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <StatusDot issue={issue} />
          {`${isRoughIdea(issue) ? "Rough idea" : STATUS[issue.status].label} · #${issue.id} · ${issue.assignee === null ? "Free to claim" : displayName(issue.assignee, board.viewer)}`}
          <ProjectTag name={projectLabel(board, issue.project)} />
          {issue.parked ? <span>Parked: Dreaming leaves it alone</span> : null}
          {night ? (
            <span>
              {`Number ${night.place} in your night order${night.beforeChecks ? ", before the nightly checks" : ""}`}
            </span>
          ) : null}
        </p>
        <h2 className="text-lg font-semibold tracking-tight text-balance break-words" dir="auto">
          {heading}
        </h2>
      </header>
      <IssueActions issue={issue} board={board} environmentId={environmentId} />
      <DetailColumns
        aside={
          <DetailSection title="Activity">
            <IssueHistory
              viewer={board.viewer}
              events={board.events.filter((event) => event.issueId === issue.id)}
            />
          </DetailSection>
        }
      >
        {body ? (
          <p className="max-w-prose whitespace-pre-wrap break-words" dir="auto">
            {body}
          </p>
        ) : null}
        {isRoughIdea(issue) ? (
          <PlanIdea issue={issue} board={board} environmentId={environmentId} />
        ) : issue.acceptance ? (
          <DetailSection title="Done when">
            <p className="max-w-prose whitespace-pre-wrap break-words" dir="auto">
              {issue.acceptance}
            </p>
          </DetailSection>
        ) : null}
        <WorkPlace issue={issue} board={board} environmentId={environmentId} />
        {steps.length > 0 ? (
          <DetailSection
            title={`Steps · ${steps.filter((step) => step.status === "done").length} of ${steps.length} done`}
          >
            <ul className="-mx-2">
              {steps.map((step) => (
                <ListRow
                  key={step.id}
                  wrap
                  leading={<StatusDot issue={step} />}
                  title={splitTitle(step.title).heading}
                  onClick={() => onOpen(step.id)}
                />
              ))}
            </ul>
          </DetailSection>
        ) : null}
      </DetailColumns>
    </article>
  );
}

function IssueActions({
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
  /** The action whose note is being written. */
  const [noting, setNoting] = useState<TeamIssueAction | null>(null);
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
    if (result._tag === "Failure") return setError(commandError(result));
    setNote("");
    setNoting(null);
  };
  if (actions.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {issue.status === "review"
          ? `${displayName(issue.asked ?? teamUser(issue.reporter), board.viewer)} checks this one.`
          : issue.status === "done"
            ? `Only ${displayName(issue.assignee ?? "", board.viewer)} can reopen this.`
            : `${displayName(issue.assignee ?? "", board.viewer)} is on this.`}
      </p>
    );
  }
  const worker = displayName(issue.assignee ?? "", board.viewer);
  const teammates = board.members.filter((member) => member !== board.viewer);
  return (
    <div className="flex flex-col gap-2">
      {actions.includes("pass") ? (
        <p className="text-sm text-muted-foreground">
          {`${worker} says this is finished. Approve it if it's right, or send it back with what's wrong.`}
        </p>
      ) : actions.includes("answer") ? (
        <p className="text-sm text-muted-foreground">{`${worker} is waiting for your answer.`}</p>
      ) : null}
      {noting !== null && actions.includes(noting) ? (
        <form
          className="flex max-w-prose flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim() !== "" && !saving) void run(noting);
          }}
        >
          <Label htmlFor={noteId}>{NOTE_LABELS[noting] ?? "Note for the team"}</Label>
          <Textarea
            id={noteId}
            autoFocus
            value={note}
            maxLength={2000}
            onChange={(event) => setNote(event.target.value)}
          />
          {teammates.length > 0 && (noting === "submit" || noting === "block") ? (
            <p className="text-xs text-muted-foreground">
              {`To ask a teammate, write their name with an @, like @${teammates[0]}.`}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={saving || note.trim() === ""}>
              {ACTION_LABELS[noting]}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setNoting(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {actions.map((action, index) => (
            <Button
              key={action}
              size="sm"
              variant={index === 0 ? "default" : "outline"}
              disabled={saving}
              onClick={() => (teamActionNeedsNote(action) ? setNoting(action) : void run(action))}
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
    <DetailSection title="Where to work">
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
    </DetailSection>
  );
}
