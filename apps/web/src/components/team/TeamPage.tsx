/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PersonalItem, TeamBoard, TeamIssue, TeamProject } from "@t3tools/contracts/team";
import { findTeamProject, isRoughIdea } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRightIcon, LayoutGridIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { isElectron } from "~/env";
import { cn } from "../../lib/utils";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogPopup } from "../ui/dialog";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { ForYou } from "./ForYou";
import { NewIdeaForm } from "./NewIdeaForm";
import {
  displayName,
  LinkOrPath,
  NO_PROJECT,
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
  issues: "Ideas",
  projects: "Projects",
  updates: "Updates",
};

const ISSUE_FILTERS = [
  { value: "active", label: "All open" },
  { value: "issues", label: "Issues" },
  { value: "rough", label: "Rough ideas" },
  { value: "unclaimed", label: "Free to claim" },
  { value: "done", label: "Done" },
] as const;
type IssueFilter = (typeof ISSUE_FILTERS)[number]["value"];

const FILTERS: Record<IssueFilter, (issue: TeamIssue) => boolean> = {
  active: (issue) => issue.status !== "done",
  issues: (issue) => issue.status !== "done" && !isRoughIdea(issue),
  rough: isRoughIdea,
  unclaimed: (issue) => issue.status === "open",
  done: (issue) => issue.status === "done",
};

const CATEGORIES = [
  {
    title: "Issues",
    about: "Part of a project, with a clear finish. Ready to be picked up.",
    includes: (issue: TeamIssue) => !isRoughIdea(issue),
  },
  {
    title: "Rough ideas",
    about: "Still missing a project or a clear finish. Open one to fill it in.",
    includes: isRoughIdea,
  },
] as const;

export function TeamPage() {
  const view = useSearch({ from: "/_chat/team" }).view ?? DEFAULT_TEAM_VIEW;
  const [creating, setCreating] = useState<{ from: PersonalItem | null } | null>(null);
  const changePersonal = useAtomCommand(teamEnvironment.changePersonal);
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
              Add a project
            </Button>
          ) : (
            <Button size="sm" onClick={() => setCreating({ from: null })}>
              <PlusIcon aria-hidden />
              New idea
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
                onShare={(item) => setCreating({ from: item })}
              />
            ) : null}
          </div>
        </div>
      </div>
      {board && environmentId ? (
        <Dialog open={creating !== null} onOpenChange={(open) => !open && setCreating(null)}>
          <DialogPopup>
            <NewIdeaForm
              board={board}
              environmentId={environmentId}
              initialTitle={creating?.from?.text ?? ""}
              onCreated={() => {
                const shared = creating?.from;
                setCreating(null);
                if (shared) {
                  void changePersonal({ environmentId, input: { before: shared, after: null } });
                }
              }}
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

/** Issues under their project, with those that have none last. */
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
      // An opened issue stays in view after an action moves it out of the filter.
      const shown = board.issues.filter(
        (issue) =>
          issue.id === selectedId ||
          (FILTERS[filter](issue) &&
            (project === ALL_PROJECTS ||
              (project === NO_PROJECT
                ? issue.project === ""
                : issue.project.toLowerCase() === project.toLowerCase()))),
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
                <SelectItem value={NO_PROJECT}>{NO_PROJECT}</SelectItem>
              </SelectPopup>
            </Select>
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing here.</p>
          ) : null}
          {CATEGORIES.map(({ title, about, includes }) => {
            const issues = shown.filter(includes);
            return issues.length === 0 ? null : (
              <section key={title} className="flex flex-col gap-4">
                <div>
                  <h2 className="text-base font-semibold">
                    {title}{" "}
                    <span className="text-sm font-normal text-muted-foreground tabular-nums">
                      {issues.length}
                    </span>
                  </h2>
                  <p className="text-xs text-muted-foreground">{about}</p>
                </div>
                {issuesByProject(board, issues).map(([name, group]) => (
                  <ProjectGroup key={name} board={board} name={name}>
                    <IssueList issues={group} {...listProps} />
                  </ProjectGroup>
                ))}
              </section>
            );
          })}
        </div>
      );
    }
    case "projects":
      return <TeamProjects board={board} environmentId={environmentId} onPublish={onPublish} />;
    case "updates":
      return <TeamUpdates board={board} />;
  }
}

function ProjectGroup({
  board,
  name,
  children,
}: {
  board: TeamBoard;
  name: string;
  children: ReactNode;
}) {
  const link = findTeamProject(board.projects, name)?.link;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-muted-foreground">
        <h3 className="text-sm font-medium text-foreground" dir="auto">
          {name || NO_PROJECT}
        </h3>
        {link ? <LinkOrPath value={link} /> : null}
      </div>
      {children}
    </section>
  );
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
