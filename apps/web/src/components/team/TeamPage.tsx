/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TeamBoard, TeamIssue, TeamProject } from "@t3tools/contracts/team";
import { findTeamProject } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRightIcon, LayoutGridIcon, PlusIcon } from "lucide-react";
import { useId, useState } from "react";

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
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { ForYou } from "./ForYou";
import {
  commandError,
  displayName,
  ErrorNote,
  Field,
  LinkOrPath,
  NEW_IDEAS,
  projectLabel,
  STATUS,
  teamProjectNames,
} from "./teamDisplay";
import { PublishProjectForm, TeamProjects } from "./TeamProjects";
import { TeamIssueDetail } from "./TeamIssueDetail";
import { DEFAULT_TEAM_VIEW, type TeamView } from "./teamSearch";
import { TeamUpdates } from "./TeamUpdates";
import { teamEnvironment, useTeamBoard } from "./useTeamBoard";

const VIEW_TITLES: Record<TeamView, string> = {
  you: "For you",
  issues: "Issues",
  projects: "Projects",
  updates: "Updates",
};

const ISSUE_FILTERS = [
  { value: "active", label: "All open" },
  { value: "unclaimed", label: "Free to claim" },
  { value: "done", label: "Done" },
] as const;
type IssueFilter = (typeof ISSUE_FILTERS)[number]["value"];

const matchesFilter = (issue: TeamIssue, filter: IssueFilter) =>
  filter === "active"
    ? issue.status !== "done"
    : filter === "unclaimed"
      ? issue.status === "open"
      : issue.status === "done";

export function TeamPage() {
  const view = useSearch({ from: "/_chat/team" }).view ?? DEFAULT_TEAM_VIEW;
  const [creating, setCreating] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [publishing, setPublishing] = useState<{ project: TeamProject | null } | null>(null);
  const { environmentId, query } = useTeamBoard();
  const board = query.data?.board ?? null;
  const boardView =
    board && environmentId && view !== "you" ? (
      <BoardView
        board={board}
        environmentId={environmentId}
        view={view}
        onPublish={(project) => setPublishing({ project })}
      />
    ) : null;
  return (
    <SidebarInset
      {...workspaceAreaProps("team", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{VIEW_TITLES[view]}</h1>
          {view === "you" ? (
            <Button
              size="sm"
              variant={customizing ? "default" : "outline"}
              aria-pressed={customizing}
              onClick={() => setCustomizing(!customizing)}
            >
              <LayoutGridIcon aria-hidden />
              {customizing ? "Done" : "Customize"}
            </Button>
          ) : null}
          {!board || view === "updates" || (view === "you" && customizing) ? null : view ===
            "projects" ? (
            <Button size="sm" onClick={() => setPublishing({ project: null })}>
              <PlusIcon aria-hidden />
              Share a project
            </Button>
          ) : (
            <Button size="sm" onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden />
              New issue
            </Button>
          )}
        </WorkspacePageHeader>
        <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <div
            className={cn(
              "mx-auto flex w-full flex-col gap-8 px-4 py-6",
              view === "you" ? "max-w-7xl" : "max-w-3xl",
            )}
          >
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
            {boardView}
            {board || query.error ? null : (
              <p className="text-sm text-muted-foreground">
                {environmentId === null || query.isSuccess
                  ? "No team board on your connected machines. Connect the one your Treehouse team uses in Settings, under Environments."
                  : "Loading the board…"}
              </p>
            )}
            {view === "you" ? (
              <ForYou
                board={board}
                environmentId={environmentId}
                result={query.data}
                customizing={customizing}
              />
            ) : null}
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
      {board && environmentId ? (
        <Dialog open={publishing !== null} onOpenChange={(open) => !open && setPublishing(null)}>
          <DialogPopup>
            <PublishProjectForm
              board={board}
              environmentId={environmentId}
              project={publishing?.project ?? null}
              onPublished={() => setPublishing(null)}
            />
          </DialogPopup>
        </Dialog>
      ) : null}
    </SidebarInset>
  );
}

const ALL_PROJECTS = "";

/** Issues under their project, with new ideas last. */
function issuesByProject(board: TeamBoard, issues: readonly TeamIssue[]) {
  const groups = Map.groupBy(issues, (issue) => projectLabel(board, issue.project));
  return [...groups].toSorted(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b));
}

function BoardView({
  board,
  environmentId,
  view,
  onPublish,
}: {
  board: TeamBoard;
  environmentId: EnvironmentId;
  view: Exclude<TeamView, "you">;
  onPublish: (project: TeamProject | null) => void;
}) {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_chat/team" });
  const selectedId = search.issue ?? null;
  const project = search.project ?? ALL_PROJECTS;
  const [filter, setFilter] = useState<IssueFilter>("active");
  const show = (next: { issue?: number | null; project?: string }) => {
    const issue = next.issue === undefined ? selectedId : next.issue;
    const only = next.project ?? project;
    void navigate({
      to: "/team",
      search: { view, ...(issue ? { issue } : {}), ...(only ? { project: only } : {}) },
    });
  };
  const listProps = {
    board,
    environmentId,
    selectedId,
    onSelect: (issue: number | null) => show({ issue }),
  };
  switch (view) {
    case "issues": {
      const groups = issuesByProject(
        board,
        // An opened issue stays in view after an action moves it out of the filter.
        board.issues.filter(
          (issue) =>
            issue.id === selectedId ||
            (matchesFilter(issue, filter) &&
              (project === ALL_PROJECTS ||
                (project === NEW_IDEAS
                  ? issue.project === ""
                  : issue.project.toLowerCase() === project.toLowerCase()))),
        ),
      );
      return (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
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
            <Select
              value={project}
              onValueChange={(next) => show({ issue: null, project: next ?? ALL_PROJECTS })}
            >
              <SelectTrigger size="sm" className="w-auto" aria-label="Project">
                <SelectValue>{project || "All projects"}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value={ALL_PROJECTS}>All projects</SelectItem>
                {teamProjectNames(board).map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
                <SelectItem value={NEW_IDEAS}>{NEW_IDEAS}</SelectItem>
              </SelectPopup>
            </Select>
          </div>
          {groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">No issues here.</p>
          ) : (
            groups.map(([name, issues]) => {
              const link = findTeamProject(board.projects, name)?.link;
              return (
                <section key={name} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-muted-foreground">
                    <h2 className="text-sm font-medium text-foreground" dir="auto">
                      {name || NEW_IDEAS}
                    </h2>
                    {link ? (
                      <LinkOrPath value={link} />
                    ) : (
                      <span>{name ? "No stable version shared yet" : "Not part of a project"}</span>
                    )}
                  </div>
                  <IssueList issues={issues} {...listProps} />
                </section>
              );
            })
          )}
        </div>
      );
    }
    case "projects":
      return <TeamProjects board={board} environmentId={environmentId} onPublish={onPublish} />;
    case "updates":
      return <TeamUpdates board={board} />;
  }
}

interface IssueListProps {
  readonly board: TeamBoard;
  readonly environmentId: EnvironmentId;
  readonly issues: readonly TeamIssue[];
  readonly selectedId: number | null;
  readonly onSelect: (id: number | null) => void;
}

function IssueList({ board, environmentId, issues, selectedId, onSelect }: IssueListProps) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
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
                <span className="block break-words text-sm" dir="auto">
                  {issue.title}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {`#${issue.id} · ${issue.assignee === null ? "Free to claim" : displayName(issue.assignee)}`}
                </span>
              </span>
              <Badge variant={status.variant}>{status.label}</Badge>
            </button>
            {open ? (
              <div className="border-t bg-muted/24 px-4 py-4 sm:pl-10">
                <TeamIssueDetail issue={issue} board={board} environmentId={environmentId} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

const ANYONE = "";
const NEW_IDEA = "";
/** Not a possible name: names are trimmed. */
const OTHER_PROJECT = " other";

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
  const current = useSearch({ from: "/_chat/team" }).project;
  const names = teamProjectNames(board);
  const [choice, setChoice] = useState(
    () => names.find((name) => name.toLowerCase() === current?.toLowerCase()) ?? NEW_IDEA,
  );
  const [otherProject, setOtherProject] = useState("");
  const [workIn, setWorkIn] = useState("");
  const project = choice === OTHER_PROJECT ? otherProject.trim() : choice;
  const [assignee, setAssignee] = useState(ANYONE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setSaving(true);
    setError(null);
    const input = {
      title: title.trim(),
      acceptance,
      project,
      workIn: project ? workIn : "",
      assignee: assignee || null,
    };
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
          <Field id={`${id}-project`} label="Project">
            <Select value={choice} onValueChange={(next) => setChoice(next ?? NEW_IDEA)}>
              <SelectTrigger id={`${id}-project`} size="sm" className="w-auto">
                <SelectValue>
                  {choice === NEW_IDEA
                    ? "New idea, no project yet"
                    : choice === OTHER_PROJECT
                      ? "Another project"
                      : choice}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value={NEW_IDEA}>New idea, no project yet</SelectItem>
                {names.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
                <SelectItem value={OTHER_PROJECT}>Another project</SelectItem>
              </SelectPopup>
            </Select>
          </Field>
          {choice === OTHER_PROJECT ? (
            <Field id={`${id}-other`} label="Project name">
              <Input
                id={`${id}-other`}
                value={otherProject}
                maxLength={60}
                onChange={(event) => setOtherProject(event.target.value)}
              />
            </Field>
          ) : null}
          {choice === NEW_IDEA ? null : (
            <Field id={`${id}-work`} label="Where to work (optional)">
              <Input
                id={`${id}-work`}
                value={workIn}
                maxLength={300}
                onChange={(event) => setWorkIn(event.target.value)}
                placeholder="Branch, folder or link"
              />
            </Field>
          )}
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
          <ErrorNote>{error}</ErrorNote>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button
          type="submit"
          disabled={saving || title.trim() === "" || (choice === OTHER_PROJECT && project === "")}
        >
          Add issue
        </Button>
      </DialogFooter>
    </form>
  );
}
