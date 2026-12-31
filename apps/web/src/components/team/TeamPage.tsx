/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PersonalItem, TeamBoard, TeamIssue, TeamProject } from "@t3tools/contracts/team";
import { isRoughIdea } from "@t3tools/shared/teamBoard";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { LayoutGridIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Dialog, DialogPopup } from "../ui/dialog";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { ForYou } from "./ForYou";
import { NewIdeaForm } from "./NewIdeaForm";
import { ListGroup, ListRow, SplitView } from "./SplitView";
import { NO_PROJECT, projectLabel, splitTitle, StatusDot, teamProjectNames } from "./teamDisplay";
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
  { value: "active", label: "All" },
  { value: "issues", label: "Issues" },
  { value: "rough", label: "Rough ideas" },
  { value: "done", label: "Done" },
] as const;
type IssueFilter = (typeof ISSUE_FILTERS)[number]["value"];

const FILTERS: Record<IssueFilter, (issue: TeamIssue) => boolean> = {
  active: (issue) => issue.status !== "done",
  issues: (issue) => issue.status !== "done" && !isRoughIdea(issue),
  rough: isRoughIdea,
  done: (issue) => issue.status === "done",
};

/** From most to least in need of someone. Every issue is in exactly one. */
const STAGES: readonly {
  readonly title: string;
  readonly includes: (issue: TeamIssue) => boolean;
}[] = [
  { title: "Needs check", includes: (issue) => issue.status === "review" },
  { title: "Blocked", includes: (issue) => issue.status === "blocked" },
  { title: "In progress", includes: (issue) => issue.status === "inProgress" },
  {
    title: "Ready to pick up",
    includes: (issue) =>
      (issue.status === "open" || issue.status === "assigned") && !isRoughIdea(issue),
  },
  { title: "Rough ideas", includes: isRoughIdea },
  { title: "Done", includes: (issue) => issue.status === "done" },
];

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
        {query.error ? (
          <div
            className="flex flex-wrap items-center gap-3 border-b px-4 py-2 text-sm"
            role="alert"
          >
            <p className="min-w-48 flex-1">
              {query.error}
              {board ? " What you see may be out of date." : ""}
            </p>
            <Button size="sm" variant="outline" onClick={query.refresh}>
              Try again
            </Button>
          </div>
        ) : null}
        {board || query.error ? null : (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {environmentId === null || query.isSuccess
              ? "No team board on your connected machines. Connect the one your Treehouse team uses in Settings, under Environments."
              : "Loading the board…"}
          </p>
        )}
        {boardView}
        {view === "you" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <ForYou
              board={board}
              environmentId={environmentId}
              result={query.data}
              customizing={customizing}
              onShare={(item) => setCreating({ from: item })}
            />
          </div>
        ) : null}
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
  switch (view) {
    case "issues":
      return <Ideas board={board} environmentId={environmentId} />;
    case "projects":
      return <TeamProjects board={board} environmentId={environmentId} onPublish={onPublish} />;
    case "updates":
      return (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <TeamUpdates board={board} />
        </div>
      );
  }
}

function Ideas({ board, environmentId }: { board: TeamBoard; environmentId: EnvironmentId }) {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_chat/team" });
  const project = search.project ?? ALL_PROJECTS;
  const [filter, setFilter] = useState<IssueFilter>("active");
  const show = (issue: number | null, only = project) =>
    void navigate({
      to: "/team",
      search: {
        view: "issues",
        ...(issue ? { issue } : {}),
        ...(only ? { project: only } : {}),
      },
    });
  const chosen = board.issues.find((issue) => issue.id === search.issue);
  const shown = board.issues.filter(
    (issue) =>
      // An opened issue stays in the list after an action moves it out of the filter.
      issue === chosen ||
      (FILTERS[filter](issue) &&
        (project === ALL_PROJECTS ||
          (project === NO_PROJECT
            ? issue.project === ""
            : issue.project.toLowerCase() === project.toLowerCase()))),
  );
  const groups = STAGES.map(({ title, includes }) => ({
    title,
    issues: shown.filter(includes),
  })).filter(({ issues }) => issues.length > 0);
  const selected = chosen ?? groups[0]?.issues[0];
  return (
    <SplitView
      toolbar={
        <>
          <ToggleGroup
            aria-label="Filter ideas"
            value={[filter]}
            onValueChange={(value) => {
              const next = ISSUE_FILTERS.find((option) => option.value === value[0]);
              if (!next) return;
              setFilter(next.value);
              if (chosen) show(null);
            }}
          >
            {ISSUE_FILTERS.map((option) => (
              <Toggle key={option.value} value={option.value}>
                {option.label}
              </Toggle>
            ))}
          </ToggleGroup>
          <Select value={project} onValueChange={(next) => show(null, next ?? ALL_PROJECTS)}>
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
        </>
      }
      list={
        groups.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">Nothing here.</p>
        ) : (
          groups.map(({ title, issues }) => (
            <ListGroup key={title} title={title} count={issues.length}>
              {issues.map((issue) => (
                <ListRow
                  key={issue.id}
                  leading={<StatusDot issue={issue} />}
                  title={splitTitle(issue.title).heading}
                  trailing={
                    issue.project && project === ALL_PROJECTS ? (
                      <span
                        className="max-w-32 shrink-0 truncate text-xs text-muted-foreground"
                        dir="auto"
                      >
                        {projectLabel(board, issue.project)}
                      </span>
                    ) : null
                  }
                  selected={issue === selected}
                  onClick={() => show(issue.id)}
                />
              ))}
            </ListGroup>
          ))
        )
      }
      detail={
        selected ? (
          <TeamIssueDetail
            key={selected.id}
            issue={selected}
            board={board}
            environmentId={environmentId}
          />
        ) : null
      }
      detailOpen={chosen !== undefined}
      onBack={() => show(null)}
    />
  );
}
