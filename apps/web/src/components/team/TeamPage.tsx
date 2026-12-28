/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import {
  applyTeamIssueAction,
  createTeamIssue,
  EXAMPLE_TEAM_WORKSPACE,
  teamActionNeedsNote,
  teamIssueActions,
  teamQueue,
  toggleTeamProjectUse,
  type TeamEvent,
  type TeamIssue,
  type TeamIssueAction,
  type TeamIssueStatus,
  type TeamWorkspace,
} from "@t3tools/client-runtime/team-workspace";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "../../lib/utils";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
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
import type { TeamView } from "./teamSearch";
import { useTeamWorkspace } from "./useTeamWorkspace";

type Update = (change: (workspace: TeamWorkspace) => TeamWorkspace) => void;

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
  start: "Start work",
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
  claim: "claimed",
  start: "started",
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
  projects: "Shared projects",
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

const formatEventTime = (at: string) =>
  new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const memberName = (workspace: TeamWorkspace, id: string | null) =>
  workspace.members.find((member) => member.id === id)?.name ?? "Unassigned";

const projectName = (workspace: TeamWorkspace, id: string | null) =>
  workspace.projects.find((project) => project.id === id)?.name ?? "General";

export function TeamPage() {
  const search = useSearch({ from: "/_chat/team" });
  const navigate = useNavigate();
  const [workspace, update] = useTeamWorkspace();
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<IssueFilter>("active");
  const view = search.view ?? "briefing";
  const selectedId = search.issue ?? null;
  const openIssue = (id: number | null) =>
    void navigate({ to: "/team", search: { view, ...(id === null ? {} : { issue: id }) } });
  const listProps = { workspace, update, selectedId, onSelect: openIssue };
  const queue = teamQueue(workspace);
  const unclaimed = workspace.issues.filter((issue) => issue.status === "open");

  return (
    <SidebarInset
      {...workspaceAreaProps("team", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{VIEW_TITLES[view]}</h1>
          {view === "issues" || view === "briefing" ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden />
              New issue
            </Button>
          ) : null}
        </WorkspacePageHeader>
        <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6">
            <ExampleNotice
              workspace={workspace}
              onViewAs={(viewerId) => update((current) => ({ ...current, viewerId }))}
              onReset={() => {
                update(EXAMPLE_TEAM_WORKSPACE);
                openIssue(null);
              }}
            />
            {view === "briefing" ? (
              <>
                <IssueSection
                  title="Waiting on you"
                  empty="Nothing is waiting on you."
                  issues={queue}
                  {...listProps}
                />
                <IssueSection
                  title="Up for grabs"
                  empty="Every issue has an owner."
                  issues={unclaimed}
                  {...listProps}
                />
              </>
            ) : null}
            {view === "issues" ? (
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
                  issues={workspace.issues.filter(
                    (issue) => issue.id === selectedId || matchesFilter(issue, filter),
                  )}
                  {...listProps}
                />
              </div>
            ) : null}
            {view === "projects" ? <ProjectList workspace={workspace} update={update} /> : null}
            {view === "activity" ? (
              <EventList workspace={workspace} events={workspace.events} />
            ) : null}
          </div>
        </div>
      </div>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogPopup>
          <NewIssueForm
            workspace={workspace}
            onCreate={(input) => {
              update((current) => createTeamIssue(current, input));
              setCreating(false);
            }}
          />
        </DialogPopup>
      </Dialog>
    </SidebarInset>
  );
}

function ExampleNotice({
  workspace,
  onViewAs,
  onReset,
}: {
  workspace: TeamWorkspace;
  onViewAs: (memberId: string) => void;
  onReset: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
      <span className="min-w-48 flex-1">
        Example team. Changes stay in this browser and nobody else sees them.
      </span>
      <Select
        value={workspace.viewerId}
        onValueChange={(value) => {
          if (value !== null) onViewAs(value);
        }}
      >
        <SelectTrigger size="sm" className="w-auto" aria-label="View as">
          <SelectValue>{`View as ${memberName(workspace, workspace.viewerId)}`}</SelectValue>
        </SelectTrigger>
        <SelectPopup>
          {workspace.members.map((member) => (
            <SelectItem key={member.id} value={member.id}>
              {member.name}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      <Button size="sm" variant="ghost" onClick={onReset}>
        Reset examples
      </Button>
    </div>
  );
}

interface IssueListProps {
  readonly workspace: TeamWorkspace;
  readonly update: Update;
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

function RowList({ children }: { children: ReactNode }) {
  return <ul className="divide-y overflow-hidden rounded-lg border">{children}</ul>;
}

function IssueList({ workspace, update, issues, empty, selectedId, onSelect }: IssueListProps) {
  if (issues.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <RowList>
      {issues.map((issue) => {
        const open = issue.id === selectedId;
        const status = STATUS[issue.status];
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
                <span className="block text-sm" dir="auto">
                  {issue.title}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {`#${issue.id} · ${projectName(workspace, issue.projectId)} · ${memberName(workspace, issue.assigneeId)}`}
                </span>
              </span>
              <Badge variant={status.variant}>{status.label}</Badge>
            </button>
            {open ? <IssueDetail issue={issue} workspace={workspace} update={update} /> : null}
          </li>
        );
      })}
    </RowList>
  );
}

function IssueDetail({
  issue,
  workspace,
  update,
}: {
  issue: TeamIssue;
  workspace: TeamWorkspace;
  update: Update;
}) {
  const noteId = useId();
  const [note, setNote] = useState("");
  const actions = teamIssueActions(issue, workspace.viewerId);
  const takesNote = actions.some(teamActionNeedsNote);
  return (
    <div className="flex flex-col gap-4 border-t bg-muted/24 px-4 py-4 text-sm sm:pl-10">
      {issue.acceptance ? (
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">Done when</h3>
          <p dir="auto">{issue.acceptance}</p>
        </div>
      ) : null}
      <EventList
        workspace={workspace}
        events={workspace.events.filter((event) => event.issueId === issue.id)}
        withinIssue
      />
      {actions.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {issue.status === "review"
            ? "Someone else on the team has to check this."
            : `${memberName(workspace, issue.assigneeId)} is on this.`}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {takesNote ? (
            <>
              <Label htmlFor={noteId}>Note for the team</Label>
              <Textarea
                id={noteId}
                value={note}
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
                disabled={teamActionNeedsNote(action) && note.trim() === ""}
                onClick={() => {
                  const at = new Date().toISOString();
                  update((current) =>
                    applyTeamIssueAction(current, { issueId: issue.id, action, note, at }),
                  );
                  setNote("");
                }}
              >
                {ACTION_LABELS[action]}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ProjectList({ workspace, update }: { workspace: TeamWorkspace; update: Update }) {
  return (
    <RowList>
      {workspace.projects.map((project) => {
        const using = project.usedBy.includes(workspace.viewerId);
        return (
          <li key={project.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <div className="min-w-48 flex-1">
              <h2 className="font-medium">
                {project.name}{" "}
                <span className="font-normal text-muted-foreground">{`v${project.stableVersion}`}</span>
              </h2>
              <p>{project.summary}</p>
              <p className="text-xs text-muted-foreground">
                {`${memberName(workspace, project.maintainerId)} maintains it · ${project.usedBy.length} of ${workspace.members.length} use it`}
              </p>
              {using ? <p className="mt-1 text-xs">{`Start here: ${project.firstStep}`}</p> : null}
            </div>
            <Button
              size="sm"
              variant={using ? "outline" : "default"}
              onClick={() => update((current) => toggleTeamProjectUse(current, project.id))}
            >
              {using ? "Remove" : "Add"}
            </Button>
          </li>
        );
      })}
    </RowList>
  );
}

function EventList({
  workspace,
  events,
  withinIssue = false,
}: {
  workspace: TeamWorkspace;
  events: readonly TeamEvent[];
  withinIssue?: boolean;
}) {
  if (events.length === 0) return null;
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {events.map((event) => {
        const title = workspace.issues.find((issue) => issue.id === event.issueId)?.title ?? "";
        const subject = withinIssue ? "this" : `#${event.issueId} ${title}`;
        return (
          <li key={`${event.issueId}:${event.kind}:${event.at}`}>
            <p dir="auto">
              <span className="font-medium">{memberName(workspace, event.actorId)}</span>{" "}
              {`${EVENT_LABELS[event.kind]} ${subject}`}
            </p>
            {event.note ? (
              <p className="whitespace-pre-wrap break-words text-muted-foreground" dir="auto">
                {event.note}
              </p>
            ) : null}
            <time dateTime={event.at} className="text-xs text-muted-foreground">
              {formatEventTime(event.at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

const NONE = "";

function NewIssueForm({
  workspace,
  onCreate,
}: {
  workspace: TeamWorkspace;
  onCreate: (input: Parameters<typeof createTeamIssue>[1]) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState("");
  const [acceptance, setAcceptance] = useState("");
  const [projectId, setProjectId] = useState(NONE);
  const [assigneeId, setAssigneeId] = useState(NONE);
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() === "") return;
        onCreate({
          title,
          acceptance,
          projectId: projectId || null,
          assigneeId: assigneeId || null,
          at: new Date().toISOString(),
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>New issue</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-title`}>What needs doing?</Label>
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-acceptance`}>Done when</Label>
            <Textarea
              id={`${id}-acceptance`}
              value={acceptance}
              onChange={(event) => setAcceptance(event.target.value)}
              placeholder="What a teammate should see when they check it"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <ChoiceSelect
              label="Project"
              none="No project"
              value={projectId}
              onChange={setProjectId}
              options={workspace.projects}
            />
            <ChoiceSelect
              label="Assign to"
              none="Anyone can claim it"
              value={assigneeId}
              onChange={setAssigneeId}
              options={workspace.members}
            />
          </div>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="submit" disabled={title.trim() === ""}>
          Add issue
        </Button>
      </DialogFooter>
    </form>
  );
}

function ChoiceSelect({
  label,
  none,
  value,
  onChange,
  options,
}: {
  label: string;
  none: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { readonly id: string; readonly name: string }[];
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next ?? NONE)}>
      <SelectTrigger size="sm" className="w-auto" aria-label={label}>
        <SelectValue>{options.find((option) => option.id === value)?.name ?? none}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        <SelectItem value={NONE}>{none}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
