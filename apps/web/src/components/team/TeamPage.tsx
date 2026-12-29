/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  TeamBoard,
  TeamEvent,
  TeamIssue,
  TeamIssueAction,
  TeamIssueStatus,
} from "@t3tools/contracts/team";
import {
  teamActionNeedsNote,
  teamIssueActions,
  teamQueue,
  teamUser,
} from "@t3tools/shared/teamBoard";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "../../lib/utils";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { TeamAlertSettings } from "./TeamAlertSettings";
import type { TeamView } from "./teamSearch";
import { teamEnvironment, useTeamBoard } from "./useTeamBoard";

const STATUS = {
  open: { label: "Open", variant: "outline" },
  assigned: { label: "Assigned", variant: "secondary" },
  inProgress: { label: "In progress", variant: "info" },
  blocked: { label: "Blocked", variant: "error" },
  review: { label: "Needs check", variant: "warning" },
  done: { label: "Done", variant: "success" },
} as const satisfies Record<TeamIssueStatus, { label: string; variant: string }>;

const ACTION_LABELS: Record<TeamIssueAction, string> = {
  claim: "Claim",
  submit: "Send for check",
  block: "Mark blocked",
  unblock: "Resume work",
  release: "Release",
  pass: "Pass",
  fail: "Send back",
  reopen: "Reopen",
};

const EVENT_LABELS: Record<TeamEvent["kind"], string> = {
  create: "reported",
  progress: "posted an update on",
  close: "closed, without a check,",
  claim: "claimed",
  submit: "asked for a check on",
  block: "is blocked on",
  unblock: "resumed",
  release: "released",
  pass: "checked and closed",
  fail: "sent back",
  reopen: "reopened",
};

const VIEW_TITLES: Record<TeamView, string> = {
  briefing: "Briefing",
  issues: "Team issues",
  activity: "Activity",
};

const ISSUE_FILTERS = [
  { value: "active", label: "Active" },
  { value: "unclaimed", label: "Unclaimed" },
  { value: "done", label: "Done" },
] as const;
type IssueFilter = (typeof ISSUE_FILTERS)[number]["value"];

const matchesFilter = (issue: TeamIssue, filter: IssueFilter) =>
  filter === "active"
    ? issue.status !== "done"
    : filter === "unclaimed"
      ? issue.status === "open"
      : issue.status === "done";

const formatEventTime = (atMs: number) =>
  new Date(atMs).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const displayName = (identity: string) =>
  identity.includes("/") ? `${teamUser(identity)}'s agent` : identity;

export function TeamPage() {
  const view = useSearch({ from: "/_chat/team" }).view ?? "briefing";
  const [creating, setCreating] = useState(false);
  const { environmentId, query } = useTeamBoard();
  const board = query.data?.board ?? null;
  return (
    <SidebarInset
      {...workspaceAreaProps("team", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{VIEW_TITLES[view]}</h1>
          {board && view !== "activity" ? (
            <Button size="sm" data-tour="new-issue" onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden />
              New issue
            </Button>
          ) : null}
        </WorkspacePageHeader>
        <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6">
            {query.error ? (
              <div className="flex flex-wrap items-center gap-3 text-sm" role="alert">
                <p className="min-w-48 flex-1">
                  {query.error}
                  {board ? " What you see may be out of date." : ""}
                </p>
                <Button size="sm" variant="outline" onClick={query.refresh}>
                  Try again
                </Button>
              </div>
            ) : null}
            {board && environmentId ? (
              <>
                <BoardView board={board} environmentId={environmentId} view={view} />
                {view === "briefing" && query.data ? (
                  <TeamAlertSettings environmentId={environmentId} result={query.data} />
                ) : null}
              </>
            ) : query.error ? null : (
              <p className="text-sm text-muted-foreground">
                {environmentId === null || query.isSuccess
                  ? "No team board on your connected machines. Connect the one your Treehouse team uses in Settings, under Environments."
                  : "Loading the board…"}
              </p>
            )}
          </div>
        </div>
      </div>
      {board && environmentId ? (
        <Dialog open={creating} onOpenChange={setCreating}>
          <DialogPopup>
            <NewIssueForm
              board={board}
              environmentId={environmentId}
              onCreated={() => setCreating(false)}
            />
          </DialogPopup>
        </Dialog>
      ) : null}
    </SidebarInset>
  );
}

function BoardView({
  board,
  environmentId,
  view,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  view: TeamView;
}) {
  const navigate = useNavigate();
  const selectedId = useSearch({ from: "/_chat/team" }).issue ?? null;
  const [filter, setFilter] = useState<IssueFilter>("active");
  const listProps = {
    board,
    environmentId,
    selectedId,
    onSelect: (id: number | null) =>
      void navigate({ to: "/team", search: { view, ...(id === null ? {} : { issue: id }) } }),
  };
  switch (view) {
    case "briefing":
      return (
        <>
          <IssueSection
            title="Waiting on you"
            empty="Nothing is waiting on you."
            issues={teamQueue(board)}
            {...listProps}
          />
          <IssueSection
            title="Up for grabs"
            empty="No unclaimed issues."
            issues={board.issues.filter((issue) => issue.status === "open")}
            {...listProps}
          />
        </>
      );
    case "issues":
      return (
        <div className="flex flex-col gap-3">
          <ToggleGroup
            aria-label="Filter issues"
            value={[filter]}
            onValueChange={(value) => {
              const next = ISSUE_FILTERS.find((option) => option.value === value[0]);
              if (next) setFilter(next.value);
            }}
          >
            {ISSUE_FILTERS.map((option) => (
              <Toggle key={option.value} value={option.value}>
                {option.label}
              </Toggle>
            ))}
          </ToggleGroup>
          <IssueList
            empty="No issues here."
            // An opened issue stays in view after an action moves it out of the filter.
            issues={board.issues.filter(
              (issue) => issue.id === selectedId || matchesFilter(issue, filter),
            )}
            {...listProps}
          />
        </div>
      );
    case "activity":
      return board.events.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing has happened on the board yet.</p>
      ) : (
        <EventList board={board} events={board.events} />
      );
  }
}

interface IssueListProps {
  readonly board: TeamBoard;
  readonly environmentId: EnvironmentId;
  readonly issues: readonly TeamIssue[];
  readonly empty: string;
  readonly selectedId: number | null;
  readonly onSelect: (id: number | null) => void;
}

function IssueSection({ title, ...props }: IssueListProps & { title: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">{title}</h2>
      <IssueList {...props} />
    </section>
  );
}

function IssueList({ board, environmentId, issues, empty, selectedId, onSelect }: IssueListProps) {
  if (issues.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
      {issues.map((issue) => {
        const open = issue.id === selectedId;
        const status = STATUS[issue.status];
        const details = [
          `#${issue.id}`,
          ...(issue.project ? [issue.project] : []),
          issue.assignee === null ? "Unassigned" : displayName(issue.assignee),
        ];
        return (
          <li key={issue.id}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onSelect(open ? null : issue.id)}
              className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <ChevronRightIcon
                aria-hidden
                className={cn("size-3.5 shrink-0 text-muted-foreground", open && "rotate-90")}
              />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm" dir="auto">
                  {issue.title}
                </span>
                <span className="block text-xs text-muted-foreground">{details.join(" · ")}</span>
              </span>
              <Badge variant={status.variant}>{status.label}</Badge>
            </button>
            {open ? (
              <IssueDetail issue={issue} board={board} environmentId={environmentId} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function commandError(result: Parameters<typeof squashAtomCommandFailure>[0]): string {
  const failure = squashAtomCommandFailure(result);
  return failure instanceof Error ? failure.message : "The change wasn't saved.";
}

function IssueDetail({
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
    <div className="flex flex-col gap-4 border-t bg-muted/24 px-4 py-4 text-sm sm:pl-10">
      {issue.acceptance ? (
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">Done when</h3>
          <p className="whitespace-pre-wrap break-words" dir="auto">
            {issue.acceptance}
          </p>
        </div>
      ) : null}
      <EventList
        board={board}
        events={board.events.filter((event) => event.issueId === issue.id)}
        withinIssue
      />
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
          </div>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function EventList({
  board,
  events,
  withinIssue = false,
}: {
  board: TeamBoard;
  events: readonly TeamEvent[];
  withinIssue?: boolean;
}) {
  if (events.length === 0) return null;
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {events.map((event) => {
        const title = board.issues.find((issue) => issue.id === event.issueId)?.title ?? "";
        const subject = withinIssue ? "this" : `#${event.issueId} ${title}`;
        return (
          <li key={event.id}>
            <p className="break-words" dir="auto">
              <span className="font-medium">{displayName(event.actor)}</span>{" "}
              {`${EVENT_LABELS[event.kind]} ${subject}`}
            </p>
            {event.note ? (
              <p className="whitespace-pre-wrap break-words text-muted-foreground" dir="auto">
                {event.note}
              </p>
            ) : null}
            <time
              dateTime={new Date(event.atMs).toISOString()}
              className="text-xs text-muted-foreground"
            >
              {formatEventTime(event.atMs)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

const ANYONE = "";

function NewIssueForm({
  board,
  environmentId,
  onCreated,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  onCreated: () => void;
}) {
  const id = useId();
  const create = useAtomCommand(teamEnvironment.create, { reportFailure: false });
  const [title, setTitle] = useState("");
  const [acceptance, setAcceptance] = useState("");
  const [project, setProject] = useState("");
  const [assignee, setAssignee] = useState(ANYONE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setSaving(true);
    setError(null);
    const input = { title: title.trim(), acceptance, project, assignee: assignee || null };
    const result = await create({ environmentId, input });
    setSaving(false);
    if (result._tag === "Failure") setError(commandError(result));
    else onCreated();
  };
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() !== "" && !saving) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>New issue</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <Field id={`${id}-title`} label="What needs doing?">
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          <Field id={`${id}-acceptance`} label="Done when">
            <Textarea
              id={`${id}-acceptance`}
              value={acceptance}
              maxLength={2000}
              onChange={(event) => setAcceptance(event.target.value)}
              placeholder="What a teammate should see when they check it"
            />
          </Field>
          <Field id={`${id}-project`} label="Project (optional)">
            <Input
              id={`${id}-project`}
              value={project}
              maxLength={60}
              onChange={(event) => setProject(event.target.value)}
            />
          </Field>
          <Select value={assignee} onValueChange={(next) => setAssignee(next ?? ANYONE)}>
            <SelectTrigger size="sm" className="w-auto" aria-label="Assign to">
              <SelectValue>{assignee || "Anyone can claim it"}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={ANYONE}>Anyone can claim it</SelectItem>
              {board.members.map((member) => (
                <SelectItem key={member} value={member}>
                  {member}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {error ? (
            <p role="alert" className="text-xs text-destructive-foreground">
              {error}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="submit" disabled={saving || title.trim() === ""}>
          Add issue
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
